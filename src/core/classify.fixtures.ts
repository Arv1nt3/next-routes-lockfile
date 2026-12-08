import type {
  BuildOutputs,
  BuildResult,
  FunctionOutput,
  PrerenderFallback,
  PrerenderOutput,
  StaticFileOutput,
} from "./build-result.js";
import type { Revalidate, Route, RouteMode } from "./lockfile.js";
import path from "node:path";

// Builders for the build outputs and routes that classification tests use.
// They mirror what Next.js reports, reduced to the fields classification reads.

const DIST_DIR: string = path.join("/project", ".next");

const NO_OUTPUTS: BuildOutputs = {
  appPages: [],
  appRoutes: [],
  pages: [],
  pagesApi: [],
  prerenders: [],
  staticFiles: [],
};

const NEVER: PrerenderFallback = { initialRevalidate: false };

const buildOf = (
  outputs: Partial<BuildOutputs>,
  locales: readonly string[] = [],
  basePath = "",
): BuildResult => ({
  basePath,
  distDir: DIST_DIR,
  locales,
  outputs: { ...NO_OUTPUTS, ...outputs },
  revalidateTimes: {},
});

// A function on the Node.js runtime: its id is its route.
const functionOf = (route: string): FunctionOutput => ({
  id: route,
  pathname: route,
});

// A function on the edge runtime: its id is its entry, not its route.
const edgeFunctionOf = (entry: string, route: string): FunctionOutput => ({
  id: entry,
  pathname: route,
});

// A function of an app with a `basePath`: Next.js puts the base path in front
// of the pathname and leaves the id as it is.
const mountedFunctionOf = (
  route: string,
  basePath: string,
): FunctionOutput => ({
  id: route,
  pathname: route === "/" ? basePath : `${basePath}${route}`,
});

// Next.js lists a function together with its `.rsc` twin.
const functionsOf = (...routes: readonly string[]): FunctionOutput[] =>
  routes.flatMap((route) => [functionOf(route), functionOf(`${route}.rsc`)]);

const every = (seconds: number): PrerenderFallback => ({
  initialRevalidate: seconds,
});

// What the Pages Router serves for a path of a route with `fallback: true`
// that was not rendered at build time. Next.js reports it as the route's own
// entry, revalidating every second.
const FALLBACK_PAGE: PrerenderFallback = { initialRevalidate: 1 };

// The entry a dynamic-segment route has for itself, when there is no page to
// serve for a path that was not rendered.
const placeholderOf = (id: string, route: string = id): PrerenderOutput => ({
  id,
  parentOutputId: route,
});

const prerenderOf = (
  id: string,
  fallback: PrerenderFallback,
  route: string = id,
): PrerenderOutput => ({ fallback, id, parentOutputId: route });

const staticFileOf = (
  id: string,
  ...segments: readonly string[]
): StaticFileOutput => ({ filePath: path.join(DIST_DIR, ...segments), id });

const routeOf = (
  route: string,
  mode: RouteMode,
  details: { readonly paths?: number; readonly revalidate?: Revalidate } = {},
): Route => ({
  mode,
  paths: details.paths,
  revalidate: details.revalidate,
  route,
});

const spanOf = (min: number, max: number = min): Revalidate => ({ max, min });

export {
  FALLBACK_PAGE,
  NEVER,
  buildOf,
  edgeFunctionOf,
  every,
  functionOf,
  functionsOf,
  mountedFunctionOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
};
