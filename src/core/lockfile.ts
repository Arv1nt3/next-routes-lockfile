import { isUtf8Text, linesOf } from "./lockfile-text.js";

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

/** Why a lockfile could not be read, and where. */
interface LockfileProblem {
  /** One-based line number. */
  readonly line: number;
  /**
   * True when the file has a format that only a newer version of
   * next-routes-lockfile reads. Such a file must not be written over.
   */
  readonly newerFormat: boolean;
  readonly reason: string;
}

type ParsedLockfile =
  | { readonly ok: false; readonly problem: LockfileProblem }
  | { readonly ok: true; readonly routes: readonly Route[] };

const FORMAT_VERSION = 1;
const HEADER_PREFIX = "# next-routes-lockfile format ";
const HEADER = `${HEADER_PREFIX}${String(FORMAT_VERSION)}`;
const HEADER_INDEX = 0;
// Line numbers in problems are one-based, as editors show them.
const FIRST_LINE = 1;
const COMMENT_PREFIX = "#";
const NOT_UTF8 =
  "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8";
const WHITESPACE = /\s/gu;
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

// A line separates its fields with spaces, so a route cannot hold any. It is
// written, and later read back, with its white space percent-encoded.
const encodeRoute = (route: string): string =>
  route.replaceAll(WHITESPACE, (space) => encodeURIComponent(space));

const serializeRoute = (route: Route): string =>
  `${encodeRoute(route.route)} ${describeRendering(route)}`;

/**
 * Renders routes as lockfile text. Lines are sorted, so the same routes always
 * give the same bytes. White space in the name of a route is percent-encoded,
 * and the route is read back in that form.
 * @param routes - The routes of one build, in any order.
 * @returns The lockfile text, ending in a newline.
 */
const serializeLockfile = (routes: readonly Route[]): string => {
  const lines = routes.map((route) => serializeRoute(route)).toSorted();
  return [HEADER, ...lines, ""].join("\n");
};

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

const fail = (
  line: number,
  reason: string,
  newerFormat = false,
): ParsedLockfile => ({ ok: false, problem: { line, newerFormat, reason } });

// The format that a header names, or undefined for a line that is no header.
const formatOf = (line: string): string | undefined =>
  line.startsWith(HEADER_PREFIX) ? line.slice(HEADER_PREFIX.length) : undefined;

// A line that is no header has no format, and reads as NaN, which is never
// newer.
const isNewerFormat = (format: string | undefined): format is string =>
  Number(format) > FORMAT_VERSION;

// Text from the file is quoted the way JSON does it, so that a control
// character in it cannot change what a terminal or a log shows.
const describeFormat = (format: string): string =>
  `unsupported lockfile format ${JSON.stringify(format)}; this version of next-routes-lockfile reads format ${String(FORMAT_VERSION)}`;

// A file that a newer version wrote must never be written over, also when
// something stands above its header, such as the marker of a merge conflict.
// So every line counts, and not only the first.
const findNewerFormat = (
  lines: readonly string[],
): ParsedLockfile | undefined => {
  for (const [index, line] of lines.entries()) {
    const format = formatOf(line);
    if (isNewerFormat(format)) {
      return fail(index + FIRST_LINE, describeFormat(format), true);
    }
  }
  return undefined;
};

const checkHeader = (header: string): ParsedLockfile | undefined => {
  if (header === HEADER) {
    return undefined;
  }
  const format = formatOf(header);
  return format === undefined
    ? fail(FIRST_LINE, `expected the first line to be "${HEADER}"`)
    : fail(FIRST_LINE, describeFormat(format));
};

const isIgnoredLine = (line: string): boolean =>
  line === "" || line.startsWith(COMMENT_PREFIX);

// A line is rejected when it does not parse, or when its route is already listed.
const describeRejection = (route: Route | undefined): string =>
  route === undefined
    ? `expected "${ROUTE_LINE_SHAPE}"`
    : `route ${JSON.stringify(route.route)} is listed more than once`;

// Expects every line of the file: the header is a comment, so it is skipped
// like any other, and each index maps straight to a line number.
const parseLines = (lines: readonly string[]): ParsedLockfile => {
  const routes = new Map<string, Route>();
  for (const [index, line] of lines.entries()) {
    if (!isIgnoredLine(line)) {
      const route = parseRouteLine(line);
      if (route === undefined || routes.has(route.route)) {
        return fail(index + FIRST_LINE, describeRejection(route));
      }
      routes.set(route.route, route);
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
  return (
    findNewerFormat(lines) ??
    checkHeader(textAt(lines, HEADER_INDEX)) ??
    parseLines(lines)
  );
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
    .map((line) => parseRouteLine(line))
    .filter((route) => leavesPathsOpen(route));

export {
  ANY_PATHS,
  describeRendering,
  openRoutesOf,
  parseLockfile,
  serializeLockfile,
};
export type {
  LockfileProblem,
  ParsedLockfile,
  PathCount,
  Revalidate,
  Route,
  RouteMode,
};
