import { ANY_PATHS, describeRendering } from "./lockfile.js";
import type { Route } from "./lockfile.js";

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

const indexByName = (routes: readonly Route[]): ReadonlyMap<string, Route> =>
  new Map(routes.map((route) => [route.route, route]));

// A lockfile line with `paths=*` leaves the number of paths open, because
// content decides it and not code. The route of the build is read the same
// way, so that such a line holds for any number of paths.
const readAs = (locked: Route | undefined, built: Route): Route =>
  locked?.paths === ANY_PATHS && built.paths !== undefined
    ? { ...built, paths: ANY_PATHS }
    : built;

const rendersAlike = (was: Route, now: Route): boolean =>
  describeRendering(was) === describeRendering(readAs(was, now));

/**
 * Compares the routes of a lockfile with the routes of a build.
 * @param locked - The routes read from the lockfile.
 * @param built - The routes of the build.
 * @returns What was added, removed and changed. All three are empty when the
 *   build matches the lockfile.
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
  const lockedByName = indexByName(locked);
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
