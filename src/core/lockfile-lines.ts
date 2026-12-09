import { linesOf } from "./lockfile-text.js";
import { routeOfLine } from "./lockfile.js";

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

export { routeLinesOf };
