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

/**
 * Tells whether a route has every field of another, value for value. Code in
 * JavaScript may give a field a value of another type, such as a time as
 * text, that a lockfile line spells as the value of the right type.
 * @param one - A route.
 * @param other - Another route, if there is one.
 * @returns True when both name the same route and render it the same way.
 */
const isSameRoute = (one: Route, other?: Route): boolean =>
  other?.route === one.route &&
  other.mode === one.mode &&
  other.paths === one.paths &&
  other.revalidate?.min === one.revalidate?.min &&
  other.revalidate?.max === one.revalidate?.max;

/**
 * Reads every field once so getters cannot supply different names for
 * indexing and comparison, or two intervals for one lockfile line.
 * @param entry - A route supplied by the caller.
 * @returns The fields shared by comparison and serialization.
 */
const routeFields = (entry: Route): Route => {
  const { mode, paths, revalidate, route } = entry;
  return {
    mode,
    paths,
    revalidate:
      revalidate === undefined
        ? undefined
        : { max: revalidate.max, min: revalidate.min },
    route,
  };
};

export { ANY_PATHS, isSameRoute, routeFields };
export type { PathCount, Revalidate, Route, RouteMode };
