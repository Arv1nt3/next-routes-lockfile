import { ANY_PATHS, isSameRoute } from "./route.js";
import type { Route } from "./route.js";
import { quoted } from "../shared/quoted.js";

/** A route that renders differently in the build than the lockfile says. */
interface RouteChange {
  /** The route as the build renders it. */
  readonly now: Route;
  /** The route as the lockfile records it. */
  readonly was: Route;
}

/** Everything that differs between a lockfile and a build. */
interface RouteDiff {
  /** Routes the build has and the lockfile does not, in build order. */
  readonly added: readonly Route[];
  /** Routes both have, rendered differently, in lockfile order. */
  readonly changed: readonly RouteChange[];
  /** Routes the lockfile has and the build does not, in lockfile order. */
  readonly removed: readonly Route[];
}

const indexByName = (routes: readonly Route[]): ReadonlyMap<string, Route> => {
  const index = new Map<string, Route>();
  for (const entry of routes) {
    if (index.has(entry.route)) {
      throw new RangeError(
        `Route ${quoted(entry.route)} is listed more than once.`,
      );
    }
    index.set(entry.route, entry);
  }
  return index;
};

// A lockfile line with `paths=*` leaves the number of paths open, because
// content decides it and not code. The route of the build is read the same
// way, so that such a line holds for any number of paths.
const readAs = (locked: Route | undefined, built: Route): Route =>
  locked?.paths === ANY_PATHS && built.paths !== undefined
    ? {
        mode: built.mode,
        paths: ANY_PATHS,
        revalidate: built.revalidate,
        route: built.route,
      }
    : built;

const rendersAlike = (was: Route, now: Route): boolean =>
  isSameRoute(was, readAs(was, now));

/**
 * Compares the routes of a lockfile with the routes of a build.
 * @param locked - The routes read from the lockfile.
 * @param built - The routes of the build.
 * @returns What was added, removed and changed. All three are empty when the
 *   build matches the lockfile.
 * @throws {RangeError} If either input lists the same route twice.
 */
const diffRoutes = (
  locked: readonly Route[],
  built: readonly Route[],
): RouteDiff => {
  const lockedByName = indexByName(locked);
  const builtByName = indexByName(built);
  return {
    added: built.filter((route) => !lockedByName.has(route.route)),
    changed: locked.flatMap((was) => {
      const now = builtByName.get(was.route);
      return now === undefined || rendersAlike(was, now) ? [] : [{ now, was }];
    }),
    removed: locked.filter((route) => !builtByName.has(route.route)),
  };
};

/**
 * Carries the open path counts of a lockfile over to the routes of a build,
 * so that writing the lockfile again keeps them.
 * @param locked - The routes read from the lockfile.
 * @param built - The routes of the build.
 * @returns The routes of the build, in the same order. A route that the
 *   lockfile records with `paths=*` and that still has prerendered paths gets
 *   `paths=*` again.
 */
const keepOpenPaths = (
  locked: readonly Route[],
  built: readonly Route[],
): readonly Route[] => {
  // Both sides of a merge can carry the same wildcard.
  const lockedByName = new Map(locked.map((entry) => [entry.route, entry]));
  return built.map((route) => readAs(lockedByName.get(route.route), route));
};

/**
 * Counts the routes a diff reports.
 * @param diff - The result of {@link diffRoutes}.
 * @returns Zero when the build matches the lockfile.
 */
const countDifferences = (diff: RouteDiff): number =>
  diff.added.length + diff.changed.length + diff.removed.length;

export { countDifferences, diffRoutes, keepOpenPaths };
export type { RouteChange, RouteDiff };
