import type {
  BuildResult,
  FunctionOutput,
  PrerenderOutput,
} from "./build-result.js";
import type { Revalidate, Route, RouteMode } from "./lockfile.js";
import {
  hasDynamicSegment,
  isPublicRoute,
  pathTestOf,
  routeTestOf,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";
import type { Router } from "./route-names.js";
import path from "node:path";

// Tells a route from the payloads Next.js lists beside it.
type RouteTest = (name: string) => boolean;

// What classification knows about one route.
interface Evidence {
  /**
   * The entries that are a path: all of them for a route that is one path,
   * and those rendered at build time for a route with dynamic segments.
   */
  readonly paths: readonly PrerenderOutput[];
  readonly prerenders: readonly PrerenderOutput[];
  readonly route: string;
  /** The router whose function serves the route; none for a plain file. */
  readonly router: Router | undefined;
}

// A function is named by its `pathname`, not by its `id`: on the edge runtime
// the id is the entry of the function, which is not a route. The pathname has
// the `basePath` of the config in front, which is not part of the route.
const nameOf = (output: FunctionOutput, build: BuildResult): string =>
  withoutBasePath(output.pathname, build.basePath);

const listedNames = (build: BuildResult): string[] => {
  const { appPages, appRoutes, pages, pagesApi, prerenders, staticFiles } =
    build.outputs;
  return [
    ...[...appPages, ...appRoutes, ...pages, ...pagesApi].map((output) =>
      nameOf(output, build),
    ),
    ...[...prerenders, ...staticFiles].map((output) => output.id),
  ];
};

const appRouterRoutes = (build: BuildResult, isRoute: RouteTest): string[] =>
  [...build.outputs.appPages, ...build.outputs.appRoutes]
    .map((output) => nameOf(output, build))
    .filter((name) => isRoute(name));

// On the Node.js runtime, where the id of a function is its name, the Pages
// Router does not name a function by its route. The name is the file of the
// page, so the home page is `/index`. On the edge runtime the name is the
// route.
const ownRouteOf = (output: FunctionOutput, build: BuildResult): string => {
  const name = nameOf(output, build);
  return name === output.id ? withoutIndex(name) : name;
};

// The route of every function of the Pages Router, by the id of the function.
//
// With i18n a function is listed once more per locale, as its route with the
// locale in front. A page in a folder named like a locale looks just the
// same, so a name is such a copy only when the build also lists the page it
// would be a copy of.
const pagesRouterRoutes = (
  build: BuildResult,
  isRoute: RouteTest,
): Map<string, string> => {
  const functions = [...build.outputs.pages, ...build.outputs.pagesApi].filter(
    (output) => isRoute(nameOf(output, build)),
  );
  const listed = new Set(functions.map((output) => ownRouteOf(output, build)));
  return new Map(
    functions.map((output): [string, string] => {
      const own = ownRouteOf(output, build);
      const page = withoutLocale(own, build.locales);
      return [output.id, listed.has(page) ? page : own];
    }),
  );
};

// A page without server-side data in the Pages Router has no function and no
// prerender: it is only an HTML file among the static files. The same goes for
// some static metadata routes of the App Router, such as `/sitemap.xml`.
//
// Next.js writes both below the `server` folder of the build. Where exactly
// has moved between versions (`server/app` in 16.2, `server/route-cache`
// later), so the whole folder counts. Assets live elsewhere.
const routesOfStaticFiles = (
  build: BuildResult,
  isRoute: RouteTest,
): string[] => {
  const serverDir = path.join(build.distDir, "server") + path.sep;
  const pagesRouterDir = path.join(serverDir, "pages") + path.sep;
  return build.outputs.staticFiles
    .filter((file) => isRoute(file.id) && file.filePath.startsWith(serverDir))
    .map((file) =>
      file.filePath.startsWith(pagesRouterDir)
        ? withoutLocale(file.id, build.locales)
        : file.id,
    );
};

const isPlainFile = (evidence: Evidence): boolean =>
  evidence.prerenders.length === 0 && evidence.router === undefined;

// The entries that say how a route renders. For a route that is one path,
// that is every entry.
//
// A route with dynamic segments also has entries for itself, which say what
// is served for a path that was not rendered at build time: the shell of a
// partially prerendered route, or the fallback page of the Pages Router. How
// the route renders is read from its paths, so that a path that turns from
// fully static to partially prerendered shows, whatever the shell does. Only
// a route without any path is read from its shells. The fallback page never
// counts: Next.js reports it as revalidating every second, whatever the
// route does.
const decisiveOf = (evidence: Evidence): readonly PrerenderOutput[] => {
  const readsPaths = evidence.paths.length > 0 || evidence.router === "pages";
  return readsPaths ? evidence.paths : evidence.prerenders;
};

// A prerender says how often it revalidates. A metadata file of the App
// Router, such as `/sitemap.xml`, does not: Next.js hands it to an adapter as
// a plain file even when it is rendered again from time to time. How often is
// then only in the prerender manifest.
const intervalsOf = (
  evidence: Evidence,
  build: BuildResult,
): readonly (number | false | undefined)[] =>
  isPlainFile(evidence)
    ? [build.revalidateTimes[evidence.route]]
    : decisiveOf(evidence).map(
        (prerender) => prerender.fallback?.initialRevalidate,
      );

const revalidateOf = (
  evidence: Evidence,
  build: BuildResult,
): Revalidate | undefined => {
  const seconds = intervalsOf(evidence, build).filter(
    (value) => typeof value === "number",
  );
  return seconds.length === 0
    ? undefined
    : { max: Math.max(...seconds), min: Math.min(...seconds) };
};

// With Cache Components every prerender is marked partially static, so the
// only reliable sign of Partial Prerendering is a postponed state: the part
// of the page that waits for the request.
const isPartiallyPrerendered = (evidence: Evidence): boolean =>
  decisiveOf(evidence).some(
    (prerender) => typeof prerender.fallback?.postponedState === "string",
  );

const modeOf = (
  evidence: Evidence,
  revalidate: Revalidate | undefined,
): RouteMode => {
  if (evidence.prerenders.length === 0 && evidence.router !== undefined) {
    return "dynamic";
  }
  if (isPartiallyPrerendered(evidence)) {
    return "ppr";
  }
  return revalidate === undefined ? "static" : "isr";
};

const countPaths = (evidence: Evidence): number | undefined =>
  evidence.prerenders.length > 0 && hasDynamicSegment(evidence.route)
    ? evidence.paths.length
    : undefined;

const classify = (evidence: Evidence, build: BuildResult): Route => {
  const revalidate = revalidateOf(evidence, build);
  return {
    mode: modeOf(evidence, revalidate),
    paths: countPaths(evidence),
    revalidate,
    route: evidence.route,
  };
};

const evidenceOf = (
  route: string,
  prerenders: readonly PrerenderOutput[],
  router: Router | undefined,
): Evidence => {
  const isPath = pathTestOf(route);
  return {
    paths: prerenders.filter((prerender) => isPath(prerender.id)),
    prerenders,
    route,
    router,
  };
};

/**
 * Works out how every route of a build renders.
 *
 * Reads only what Next.js has reported since 16.2.0, so the same app gives the
 * same routes on every supported version.
 * @param build - The outputs of one build.
 * @returns One entry per route, sorted by route.
 */
const classifyRoutes = (build: BuildResult): readonly Route[] => {
  const isRoute = routeTestOf(listedNames(build));
  const pages = pagesRouterRoutes(build, isRoute);
  const routers = new Map<string, Router>([
    ...[...pages.values()].map((route): [string, Router] => [route, "pages"]),
    ...appRouterRoutes(build, isRoute).map((route): [string, Router] => [
      route,
      "app",
    ]),
  ]);
  // A prerender names its route by the id of the function that renders it,
  // which for a page of the Pages Router is not its route.
  const prerendersByRoute = Map.groupBy(
    build.outputs.prerenders.filter((prerender) => isRoute(prerender.id)),
    ({ parentOutputId }) => pages.get(parentOutputId) ?? parentOutputId,
  );
  const routes = new Set([
    ...routers.keys(),
    ...prerendersByRoute.keys(),
    ...routesOfStaticFiles(build, isRoute),
  ]);
  return [...routes]
    .filter((route) => isPublicRoute(route, routers.get(route)))
    .toSorted()
    .map((route) =>
      classify(
        evidenceOf(
          route,
          prerendersByRoute.get(route) ?? [],
          routers.get(route),
        ),
        build,
      ),
    );
};

export { classifyRoutes };
