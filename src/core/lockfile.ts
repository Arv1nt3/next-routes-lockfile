import { checkHeader, findNewerFormat, withHeader } from "./lockfile-header.js";
import { decodeRoute, encodeRoute } from "./route-encoding.js";
import { isUtf8Text, linesOf } from "./lockfile-text.js";
import type { LockfileProblem } from "./lockfile-header.js";

/** How a route is rendered. */
type RouteMode = "dynamic" | "isr" | "ppr" | "static";

/**
 * Revalidation interval in seconds. `min` and `max` differ only when the
 * prerendered paths of one route do not agree.
 */
interface Revalidate {
  readonly max: number;
  readonly min: number;
}

/**
 * Stands for any number of paths. A person writes it in a lockfile, as
 * `paths=*`, for a route whose paths come from content and not from code.
 */
const ANY_PATHS = "*";

/** How many paths of a route are prerendered: a number, or any number. */
type PathCount = number | typeof ANY_PATHS;

/** One route and how the build renders it. */
interface Route {
  readonly mode: RouteMode;
  /**
   * Paths prerendered at build time. Only set for routes with dynamic
   * segments. A build always gives a number.
   */
  readonly paths: PathCount | undefined;
  readonly revalidate: Revalidate | undefined;
  /** The route as Next.js names it, for example `/blog/[slug]`. */
  readonly route: string;
}

type ParsedLockfile =
  | { readonly ok: false; readonly problem: LockfileProblem }
  | { readonly ok: true; readonly routes: readonly Route[] };

const HEADER_INDEX = 0;
// Line numbers in problems are one-based, as editors show them.
const FIRST_LINE = 1;
// Routes start on the line below the header.
const FIRST_ROUTE_INDEX = 1;
const FIRST_ROUTE_LINE = FIRST_ROUTE_INDEX + FIRST_LINE;
const COMMENT_PREFIX = "#";
const NO_COMMENTS =
  "a lockfile keeps no comments, since update writes every line of it from the build";
const NOT_UTF8 =
  "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8";
const PATH_COUNT_EXPECTED = `expected a number of paths up to ${String(Number.MAX_SAFE_INTEGER)}, or *`;
const ESCAPE_EXPECTED =
  'expected every "%" in a route to start an escape, such as %20 for a space or %25 for "%" itself';
const ROUTE_LINE_SHAPE =
  "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]";
// Seconds are a number as JavaScript writes it, such as `300`, `0.5` or
// `1e+21`: Next.js takes any number for a revalidation time, not only a
// whole one, and a build has to be able to read back what it recorded.
const ROUTE_LINE =
  /^(?<route>\/\S*) (?<mode>\S+)(?: revalidate=(?<min>\d+(?:\.\d+)?(?:e[+-]\d+)?)(?:\.\.(?<max>\d+(?:\.\d+)?(?:e[+-]\d+)?))?)?(?: paths=(?<paths>\d+|\*))?$/u;
// Capture group positions in ROUTE_LINE. Groups are read by position because
// a match always has every position, while the type of named groups does not
// say so.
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

const serializeRoute = (route: Route): string =>
  `${encodeRoute(route.route)} ${describeRendering(route)}`;

/**
 * Renders routes as lockfile text. Lines are sorted, so the same routes always
 * give the same bytes. `%` and white space in the name of a route are
 * percent-encoded, and {@link parseLockfile} reads the name back as it was.
 * @param routes - The routes of one build, in any order.
 * @returns The lockfile text, ending in a newline.
 */
const serializeLockfile = (routes: readonly Route[]): string =>
  withHeader(routes.map((route) => serializeRoute(route)).toSorted());

// Reads one item as text; a missing item reads as "". That covers both an
// optional capture group that took no part in a match and an empty file.
const textAt = (items: readonly string[], index: number): string =>
  items[index] ?? "";

const toNumber = (digits: string): number | undefined =>
  digits === "" ? undefined : Number(digits);

const toPathCount = (text: string): PathCount | undefined =>
  text === ANY_PATHS ? ANY_PATHS : toNumber(text);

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
      toNumber(textAt(captures, MIN_GROUP)),
      toNumber(textAt(captures, MAX_GROUP)),
    ),
    route: textAt(captures, ROUTE_GROUP),
  };
};

const parseRouteLine = (line: string): Route | undefined => {
  const captures = ROUTE_LINE.exec(line);
  return captures === null ? undefined : toRoute(captures);
};

const fail = (line: number, reason: string): ParsedLockfile => ({
  ok: false,
  problem: { line, newerFormat: false, reason },
});

// What one line of a lockfile gives: its route, or why it has none.
type LineReading =
  | { readonly ok: false; readonly reason: string }
  | { readonly ok: true; readonly route: Route };

const rejected = (reason: string): LineReading => ({ ok: false, reason });

// A count beyond the safe integers changes when it is read, and is then
// written in exponent form, which no lockfile line can hold.
const isExactCount = (paths: PathCount | undefined): boolean =>
  typeof paths !== "number" || Number.isSafeInteger(paths);

const REVALIDATE_EXPECTED =
  "expected a finite number of seconds after revalidate=";

// A time beyond the largest number reads as infinity. No build reports that,
// and a report would show it as a time that no lockfile line can hold.
const isFiniteTime = (revalidate: Revalidate | undefined): boolean =>
  revalidate === undefined ||
  (Number.isFinite(revalidate.min) && Number.isFinite(revalidate.max));

// Why a line of the right shape still cannot stand in a lockfile.
const refusalOf = (route: Route): string | undefined => {
  if (!isExactCount(route.paths)) {
    return PATH_COUNT_EXPECTED;
  }
  return isFiniteTime(route.revalidate) ? undefined : REVALIDATE_EXPECTED;
};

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
    ? { ok: true, route: { ...route, route: name } }
    : rejected(refusal);
};

// The route a line records, or undefined for a line that records none.
const routeOfLine = (line: string): Route | undefined => {
  const reading = readRouteLine(line);
  return reading.ok ? reading.route : undefined;
};

const listedTwice = (route: Route): string =>
  `route ${JSON.stringify(route.route)} is listed more than once`;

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
        return fail(index + FIRST_ROUTE_LINE, listedTwice(reading.route));
      }
      routes.set(reading.route.route, reading.route);
    }
  }
  return { ok: true, routes: [...routes.values()] };
};

/**
 * Reads lockfile text. Accepts LF, CRLF and CR line endings, blanks at the end
 * of a line, and a UTF-8 byte order mark: what editors and Git may change in a
 * file without anyone seeing it.
 * @param text - The content of a lockfile.
 * @returns The routes, or the first problem found.
 */
const parseLockfile = (text: string): ParsedLockfile => {
  if (!isUtf8Text(text)) {
    return fail(FIRST_LINE, NOT_UTF8);
  }
  const lines = linesOf(text);
  const problem =
    findNewerFormat(lines) ?? checkHeader(textAt(lines, HEADER_INDEX));
  return problem === undefined
    ? parseRouteLines(lines.slice(FIRST_ROUTE_INDEX))
    : { ok: false, problem };
};

// A line that cannot be read gives no route, and so leaves nothing open.
const leavesPathsOpen = (route: Route | undefined): route is Route =>
  route?.paths === ANY_PATHS;

/**
 * Finds the routes whose number of paths a person left open with `paths=*`.
 *
 * It reads line by line and skips what it cannot read, so it also works on a
 * lockfile that as a whole cannot be read, such as one with the markers of a
 * merge conflict. A route that is open on any line counts as open.
 * @param text - The content of a lockfile, readable or not.
 * @returns Those routes, as their lines record them.
 */
const openRoutesOf = (text: string): readonly Route[] =>
  linesOf(text)
    .map((line) => routeOfLine(line))
    .filter((route) => leavesPathsOpen(route));

/**
 * Finds the line of a lockfile that records each route, splitting the text
 * into lines the way {@link parseLockfile} does.
 * @param text - The content of a lockfile.
 * @returns The line of each route, counted from 1 as editors count lines.
 */
const routeLinesOf = (text: string): ReadonlyMap<string, number> => {
  const lines = new Map<string, number>();
  for (const [index, line] of linesOf(text).entries()) {
    const route = routeOfLine(line);
    if (route !== undefined && !lines.has(route.route)) {
      lines.set(route.route, index + FIRST_LINE);
    }
  }
  return lines;
};

export {
  ANY_PATHS,
  describeRendering,
  openRoutesOf,
  parseLockfile,
  routeLinesOf,
  serializeLockfile,
};
export type { ParsedLockfile, PathCount, Revalidate, Route, RouteMode };
export type { LockfileProblem } from "./lockfile-header.js";
