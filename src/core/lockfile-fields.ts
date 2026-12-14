import type { PathCount, Revalidate, Route, RouteMode } from "./route.js";

const PATH_COUNT_EXPECTED = `expected a number of paths up to ${String(Number.MAX_SAFE_INTEGER)}, or *`;
// A count beyond the safe integers may read as another number, as
// 9007199254740993 reads as 9007199254740992, and a large enough one is
// written in exponent form, which no lockfile line can hold.
const isExactCount = (paths: PathCount | undefined): boolean =>
  typeof paths !== "number" || Number.isSafeInteger(paths);

const HALF_PAIR =
  "the name holds half of a surrogate pair, which UTF-8 text cannot hold";

const intervalProblem = (
  mode: RouteMode,
  revalidate: Revalidate | undefined,
): string | undefined => {
  if (revalidate === undefined) {
    return mode === "isr" ? "an ISR route needs revalidate=" : undefined;
  }
  if (mode === "static" || mode === "dynamic") {
    return "only ISR and PPR routes have a revalidation time";
  }
  if (!Number.isFinite(revalidate.min) || !Number.isFinite(revalidate.max)) {
    return "expected finite seconds in JavaScript's shortest form after revalidate= (for example 1 or 0.5)";
  }
  return revalidate.min > revalidate.max
    ? "the shortest revalidation time exceeds the longest"
    : undefined;
};

/**
 * Finds contradictions between the fields of a parsed route.
 * @param entry - A line that already matches the format grammar.
 * @returns Why the line cannot describe a build, if anything.
 */
const refusalOf = (entry: Route): string | undefined => {
  const { mode, paths, revalidate, route } = entry;
  if (!isExactCount(paths)) {
    return PATH_COUNT_EXPECTED;
  }
  if (!route.isWellFormed()) {
    return HALF_PAIR;
  }
  if (mode === "dynamic" && paths !== undefined) {
    return "a dynamic route has no prerendered paths";
  }
  return intervalProblem(mode, revalidate);
};

export { refusalOf };
