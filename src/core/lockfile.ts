import { ANY_PATHS, isSameRoute } from "./route.js";
import type {
  LockfileProblem,
  LockfileProblemKind,
} from "./lockfile-header.js";
import type { PathCount, Revalidate, Route, RouteMode } from "./route.js";
import { checkHeader, findNewerFormat, withHeader } from "./lockfile-header.js";
import { conflictProblem, findNul, linesOf } from "./lockfile-text.js";
import { decodeRoute, encodeRoute, spellRoute } from "./route-encoding.js";
import { quoted } from "../shared/quoted.js";
import { refusalOf } from "./lockfile-fields.js";

type ParsedLockfile =
  | { readonly ok: false; readonly problem: LockfileProblem }
  | { readonly ok: true; readonly routes: readonly Route[] };

const HEADER_INDEX = 0;
// Line numbers in problems are one-based, as editors show them.
const FIRST_LINE = 1;
const FIRST_ROUTE_INDEX = 1;
const FIRST_ROUTE_LINE = FIRST_ROUTE_INDEX + FIRST_LINE;
const COMMENT_PREFIX = "#";
const NO_COMMENTS =
  "a lockfile keeps no comments, since update writes every line of it from the build";
const ESCAPE_EXPECTED =
  'expected every "%" in a route to start an escape, such as %20 for a space or %25 for "%" itself';
const ROUTE_LINE_SHAPE =
  "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]";
// Seconds can include fractions and exponents, as JavaScript writes them.
const ROUTE_LINE =
  /^(?<route>\/\S*) (?<mode>\S+)(?: revalidate=(?<min>\d+(?:\.\d+)?(?:e[+-]\d+)?)(?:\.\.(?<max>\d+(?:\.\d+)?(?:e[+-]\d+)?))?)?(?: paths=(?<paths>\d+|\*))?$/u;
// Positions are defined for all groups, even optional ones.
const ROUTE_GROUP = 1;
const MODE_GROUP = 2;
const MIN_GROUP = 3;
const MAX_GROUP = 4;
const PATHS_GROUP = 5;

const serializeRevalidate = ({ max, min }: Revalidate): string =>
  min === max
    ? `revalidate=${String(min)}`
    : `revalidate=${String(min)}..${String(max)}`;

/**
 * Describes how a route renders, the way a lockfile line does after the route
 * name: the mode, then the revalidate interval and path count when it has them.
 * @param route - The route to describe.
 * @returns For example `isr revalidate=300 paths=12`.
 */
const describeRendering = (route: Route): string => {
  const parts: string[] = [route.mode];
  if (route.revalidate !== undefined) {
    parts.push(serializeRevalidate(route.revalidate));
  }
  if (route.paths !== undefined) {
    parts.push(`paths=${String(route.paths)}`);
  }
  return parts.join(" ");
};

// A getter can return another value on a second read. Check the same
// fields that supplied the text, including both ends of the interval.
const captureRoute = (
  entry: Route,
): { readonly fields: Route; readonly line: string } => {
  try {
    const { mode, paths, revalidate, route } = entry;
    const fields = {
      mode,
      paths,
      revalidate:
        revalidate === undefined
          ? undefined
          : { max: revalidate.max, min: revalidate.min },
      route,
    };
    return {
      fields,
      line: `${encodeRoute(route)} ${describeRendering(fields)}`,
    };
  } catch (error: unknown) {
    throw new RangeError(
      "Cannot write a route with invalid fields in a lockfile.",
      { cause: error },
    );
  }
};

// An optional group that did not match reads as empty text.
const textAt = (items: readonly string[], index: number): string =>
  items[index] ?? "";

const toNumber = (digits: string): number | undefined =>
  digits === "" ? undefined : Number(digits);

const toPathCount = (text: string): PathCount | undefined =>
  text === ANY_PATHS ? ANY_PATHS : toNumber(text);

// Require the shortest decimal spelling the writer uses. Number alone
// silently turns some edits into an unchanged interval.
const secondsOf = (digits: string): number | undefined => {
  const seconds = toNumber(digits);
  return seconds === undefined || String(seconds) === digits
    ? seconds
    : Number.NaN;
};

const toRevalidate = (
  min: number | undefined,
  max: number | undefined,
): Revalidate | undefined =>
  min === undefined ? undefined : { max: max ?? min, min };

const isRouteMode = (value: string): value is RouteMode =>
  value === "dynamic" ||
  value === "isr" ||
  value === "ppr" ||
  value === "static";

const toRoute = (captures: readonly string[]): Route | undefined => {
  const mode = textAt(captures, MODE_GROUP);
  if (!isRouteMode(mode)) {
    return undefined;
  }
  return {
    mode,
    paths: toPathCount(textAt(captures, PATHS_GROUP)),
    revalidate: toRevalidate(
      secondsOf(textAt(captures, MIN_GROUP)),
      secondsOf(textAt(captures, MAX_GROUP)),
    ),
    route: textAt(captures, ROUTE_GROUP),
  };
};

const parseRouteLine = (line: string): Route | undefined => {
  const captures = ROUTE_LINE.exec(line);
  return captures === null ? undefined : toRoute(captures);
};

const fail = (
  line: number,
  reason: string,
  kind: LockfileProblemKind = "content",
): ParsedLockfile => ({ ok: false, problem: { kind, line, reason } });

// What one line of a lockfile gives: its route, or why it has none.
type LineReading =
  | { readonly ok: false; readonly reason: string }
  | { readonly ok: true; readonly route: Route; readonly written: string };

const rejected = (reason: string): LineReading => ({ ok: false, reason });

// A lockfile holds only what `update` writes, which writes it again from the
// build: a note that a person adds would go without a word.
const readRouteLine = (line: string): LineReading => {
  if (line.startsWith(COMMENT_PREFIX)) {
    return rejected(NO_COMMENTS);
  }
  const route = parseRouteLine(line);
  if (route === undefined) {
    return rejected(`expected "${ROUTE_LINE_SHAPE}"`);
  }
  const name = decodeRoute(route.route);
  if (name === undefined) {
    return rejected(ESCAPE_EXPECTED);
  }
  const refusal = refusalOf(route);
  return refusal === undefined
    ? { ok: true, route: { ...route, route: name }, written: route.route }
    : rejected(refusal);
};

// The route a line records, or undefined for a line that records none.
const routeOfLine = (line: string): Route | undefined => {
  const reading = readRouteLine(line);
  return reading.ok ? reading.route : undefined;
};

// Use the original spelling, since `/abc` and `/%61bc` name the same route.
const listedTwice = (written: string): string =>
  `route ${spellRoute(written)} is listed more than once`;

// Reads the lines below the header. An empty line holds nothing, so it does
// no harm anywhere, and editors add one at the end of a file.
const parseRouteLines = (lines: readonly string[]): ParsedLockfile => {
  const routes = new Map<string, Route>();
  for (const [index, line] of lines.entries()) {
    if (line !== "") {
      const reading = readRouteLine(line);
      if (!reading.ok) {
        return fail(index + FIRST_ROUTE_LINE, reading.reason);
      }
      if (routes.has(reading.route.route)) {
        return fail(index + FIRST_ROUTE_LINE, listedTwice(reading.written));
      }
      routes.set(reading.route.route, reading.route);
    }
  }
  return { ok: true, routes: [...routes.values()] };
};

// A damaged interval can make a previously valid wildcard unreadable.
// Inspect every choice before the first syntax error can hide one.
const damagedChoice = (
  lines: readonly string[],
): LockfileProblem | undefined => {
  for (const [index, line] of lines.entries()) {
    if (/(?:^|\s)paths=\*(?=\s|$)/u.test(line)) {
      const reading = readRouteLine(line);
      if (!reading.ok) {
        return {
          kind: "conflict",
          line: index + FIRST_LINE,
          reason: `cannot recover paths=* from this line: ${reading.reason}`,
        };
      }
    }
  }
  return undefined;
};

/**
 * Reads lockfile text. Accepts LF, CRLF and CR line endings, blanks at the end
 * of a line, and a UTF-8 byte order mark: what editors and Git may change in a
 * file without anyone seeing it.
 * @param text - The content of a lockfile.
 * @returns The routes, or the first problem found.
 */
const parseLockfile = (text: string): ParsedLockfile => {
  const lines = linesOf(text);
  const problem =
    findNul(text) ??
    findNewerFormat(lines) ??
    conflictProblem(lines) ??
    damagedChoice(lines) ??
    checkHeader(textAt(lines, HEADER_INDEX));
  return problem === undefined
    ? parseRouteLines(lines.slice(FIRST_ROUTE_INDEX))
    : { ok: false, problem };
};

const OTHER_ROUTE =
  "it would read back as another route, as a field holds a value that the line cannot spell";
const cannotWrite = (line: string, reason: string): RangeError =>
  new RangeError(
    `Cannot write the line ${quoted(line)} in a lockfile: ${reason}.`,
  );

// Throws for the first route that would not read back from the file as it
// is. `back` holds the routes that the lines of the routes read back as.
const checkReadBack = (
  routes: readonly ReturnType<typeof captureRoute>[],
  back: readonly Route[],
): void => {
  const backByName = new Map(back.map((route) => [route.route, route]));
  for (const { fields, line } of routes) {
    if (!isSameRoute(fields, backByName.get(fields.route))) {
      throw cannotWrite(line, OTHER_ROUTE);
    }
  }
};

/**
 * Renders routes as lockfile text. Lines are sorted, so the same routes always
 * give the same bytes. `%`, white space, control characters and format
 * characters in the name of a route are percent-encoded, and
 * {@link parseLockfile} reads the name back as it was.
 * @param routes - The routes of one build, in any order.
 * @returns The lockfile text, ending in a newline.
 * @throws {RangeError} When a route would not read back from the file as it
 * is: a name that does not start with `/` or that holds half of a surrogate
 * pair, a mode that is none of the four, a time that is negative or not
 * finite, a count that is not a whole number, a field of another type, or a
 * route given twice.
 */
const serializeLockfile = (routes: readonly Route[]): string => {
  const captured = Array.from(routes, captureRoute);
  const text = withHeader(captured.map(({ line }) => line).toSorted());
  const read = parseLockfile(text);
  if (!read.ok) {
    const line = textAt(linesOf(text), read.problem.line - FIRST_LINE);
    throw cannotWrite(line, read.problem.reason);
  }
  checkReadBack(captured, read.routes);
  return text;
};

export { describeRendering, parseLockfile, routeOfLine, serializeLockfile };
export type { ParsedLockfile };
export { ANY_PATHS } from "./route.js";
export type { PathCount, Revalidate, Route, RouteMode } from "./route.js";
export type {
  LockfileProblem,
  LockfileProblemKind,
} from "./lockfile-header.js";
