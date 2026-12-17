import { ANY_PATHS, isSameRoute, routeFields } from "./route.js";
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

interface IndexedRoute {
  readonly fields: Route;
  readonly original: Route;
}

const indexByName = (
  routes: readonly Route[],
): ReadonlyMap<string, IndexedRoute> => {
  const index = new Map<string, IndexedRoute>();
  for (const original of routes) {
    const fields = routeFields(original);
    if (index.has(fields.route)) {
      throw new RangeError(
        `Route ${quoted(fields.route)} is listed more than once.`,
      );
    }
    index.set(fields.route, { fields, original });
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
  const before = [...lockedByName.values()];
  const after = [...builtByName.values()];
  return {
    added: after.flatMap(({ fields, original }) =>
      lockedByName.has(fields.route) ? [] : [original],
    ),
    changed: before.flatMap(({ fields, original }) => {
      const now = builtByName.get(fields.route);
      return now === undefined || rendersAlike(fields, now.fields)
        ? []
        : [{ now: now.original, was: original }];
    }),
    removed: before.flatMap(({ fields, original }) =>
      builtByName.has(fields.route) ? [] : [original],
    ),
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
