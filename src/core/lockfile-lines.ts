import { ANY_PATHS, routeOfLine } from "./lockfile.js";
import { linesOf, outsideMergeBases } from "./lockfile-text.js";
import type { Route } from "./lockfile.js";

// Line numbers are one-based, as editors show them.
const FIRST_LINE = 1;

/**
 * Finds the line of a lockfile that records each route, splitting the text
 * into lines the way `parseLockfile` does.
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

// A line that cannot be read gives no route, and so leaves nothing open.
const leavesPathsOpen = (route: Route | undefined): route is Route =>
  route?.paths === ANY_PATHS;

/**
 * Finds the routes whose number of paths a person left open with `paths=*`.
 *
 * It reads line by line and skips what it cannot read, so it also works on a
 * lockfile that as a whole cannot be read, such as one with the markers of a
 * merge conflict. A route that is open on any line of either side counts as
 * open. The merge base of a conflict does not count: both sides changed it.
 * @param text - The content of a lockfile, readable or not.
 * @returns Those routes, as their lines record them.
 */
const openRoutesOf = (text: string): readonly Route[] =>
  outsideMergeBases(linesOf(text))
    .map((line) => routeOfLine(line))
    .filter((route) => leavesPathsOpen(route));

export { openRoutesOf, routeLinesOf };
