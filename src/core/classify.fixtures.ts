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

const ROOT = "/";

const NEVER: PrerenderFallback = { initialRevalidate: false };

const buildOf = (
  outputs: Partial<BuildOutputs>,
  locales: readonly string[] = [],
  basePath = "",
): BuildResult => ({
  appRouterRoutes: [],
  basePath,
  dataRoutes: [],
  distDir: DIST_DIR,
  edgeRoutes: {},
  emptyShells: [],
  handlerRoutes: [],
  locales,
  outputs: { ...NO_OUTPUTS, ...outputs },
  pathOwners: {},
  renderedPaths: [],
  revalidateTimes: {},
});

// What the build directory says about a build, beside its outputs.
type Facts = Partial<
  Pick<
    BuildResult,
    | "appRouterRoutes"
    | "dataRoutes"
    | "edgeRoutes"
    | "emptyShells"
    | "handlerRoutes"
    | "pathOwners"
    | "renderedPaths"
    | "revalidateTimes"
  >
>;

// A build whose directory says this too.
const withFacts = (build: BuildResult, facts: Facts): BuildResult => ({
  ...build,
  ...facts,
});

// What Next.js calls the file of a page whose function has this name: the
// name without its leading slash.
const sourcePageOf = (name: string): string => name.slice(ROOT.length);

// A function on the Node.js runtime: its id is its route, or for the Pages
// Router the name of its file.
const functionOf = (route: string): FunctionOutput => ({
  id: route,
  pathname: route,
  sourcePage: sourcePageOf(route),
});

// The copy of a page of the Pages Router that Next.js lists for a locale: it
// has a name of its own and the file of the page.
const copyOf = (id: string, page: string): FunctionOutput => ({
  id,
  pathname: id,
  sourcePage: sourcePageOf(page),
});

// A page with its copies, as an app with these locales lists it. The route is
// the name of the page, except for the home page, which is `/index`.
const localizedOf = (
  page: string,
  locales: readonly string[],
  route: string = page,
): FunctionOutput[] => [
  functionOf(page),
  ...locales.map((locale) =>
    copyOf(route === ROOT ? `/${locale}` : `/${locale}${route}`, page),
  ),
];

// A function on the edge runtime: its id is its entry, not its route.
const edgeFunctionOf = (entry: string, route: string): FunctionOutput => ({
  id: entry,
  pathname: route,
  sourcePage: route,
});

// A function of an app with a `basePath`: Next.js puts the base path in front
// of the pathname and leaves the id as it is.
const mountedFunctionOf = (
  route: string,
  basePath: string,
): FunctionOutput => ({
  id: route,
  pathname: route === ROOT ? basePath : `${basePath}${route}`,
  sourcePage: sourcePageOf(route),
});

// Next.js reserves /index for the home page's payload and adds an index
// prefix to a literal page that would otherwise use that name.
const payloadOf = (route: string): string => {
  if (route === ROOT) {
    return "/index.rsc";
  }
  const index =
    /^\/index(?:\/|$)/u.test(route) && !/\/\[[^/]+\](?:\/|$)/u.test(route);
  return index ? `/index${route}.rsc` : `${route}.rsc`;
};

// Next.js copies a function's source to its payload. The page comes after
// its payload in appPages, and the handler comes first in appRoutes.
const appPair = (route: string, file: "page" | "route"): FunctionOutput[] => {
  const sourcePage = route === ROOT ? `/${file}` : `${route}/${file}`;
  const id = payloadOf(route);
  const output = { id: route, pathname: route, sourcePage };
  const twin = { id, pathname: id, sourcePage };
  return file === "page" ? [twin, output] : [output, twin];
};

const functionsOf = (...routes: readonly string[]): FunctionOutput[] =>
  routes.flatMap((route) => appPair(route, "page"));

const handlersOf = (...routes: readonly string[]): FunctionOutput[] =>
  routes.flatMap((route) => appPair(route, "route"));

// The Pages Router has no `.rsc` payloads: it lists a function alone.
const pagesOf = (...routes: readonly string[]): FunctionOutput[] =>
  routes.map((route) => functionOf(route));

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
  handlersOf,
  pagesOf,
  localizedOf,
  mountedFunctionOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
  withFacts,
};
