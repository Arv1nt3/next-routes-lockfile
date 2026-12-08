import type {
  BuildResult,
  FunctionOutput,
  PrerenderOutput,
} from "./build-result.js";
import {
  routeTestOf,
  withPlaceholders,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";
import type { Router } from "./route-names.js";
import path from "node:path";

// Tells a route from the payloads Next.js lists beside it.
type RouteTest = (name: string) => boolean;

// A route together with the router whose function serves it.
type Served = readonly [route: string, router: Router];

// What a build lists, by the route it belongs to.
interface Listing {
  /** The routes that are a file below the `server` folder of the build. */
  readonly files: readonly string[];
  /** The prerenders of every route that has any. */
  readonly prerenders: ReadonlyMap<string, readonly PrerenderOutput[]>;
  /** The router of every route that a function serves. */
  readonly routers: ReadonlyMap<string, Router>;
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

// On the Node.js runtime the id of a function is its name. On the edge
// runtime the id is the entry of the function.
const isOnEdge = (output: FunctionOutput, build: BuildResult): boolean =>
  nameOf(output, build) !== output.id;

// With i18n, Next.js lists a page of the Pages Router once more per locale,
// with the locale in front of its route. A page in a folder named like a
// locale looks just the same, and so does a page named like one, so a name
// cannot tell a copy from a page. The file can: a page and its copies are
// built from the same file, and only the page is named after it. On the edge
// runtime there are no copies.
const isPage = (output: FunctionOutput, build: BuildResult): boolean =>
  isOnEdge(output, build) || output.id === `/${output.sourcePage}`;

// On the Node.js runtime the Pages Router names a page by its file, so the
// home page is `/index`. On the edge runtime the pathname is the route,
// except for an index file, which some versions and bundlers name by its
// file: there the manifest of the build is asked.
const pageRouteOf = (output: FunctionOutput, build: BuildResult): string => {
  const name = nameOf(output, build);
  return isOnEdge(output, build)
    ? (build.edgeRoutes[output.id] ?? name)
    : withoutIndex(name);
};

// The route of every function of the Pages Router, by the id of the function.
// An API route has no copies per locale. It is named like a page, and its
// name never starts with `/index`, because its file is in the `api` folder.
const pagesRouterRoutes = (
  build: BuildResult,
  isRoute: RouteTest,
): Map<string, string> => {
  const { pages, pagesApi } = build.outputs;
  const functions = [
    ...pages.filter((output) => isPage(output, build)),
    ...pagesApi,
  ];
  return new Map(
    functions
      .filter((output) => isRoute(nameOf(output, build)))
      .map((output): [string, string] => [
        output.id,
        pageRouteOf(output, build),
      ]),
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

// A prerender names its route by the id of the function that renders it,
// which for a page of the Pages Router is not its route. A page of the App
// Router at `/index` has the id of the home page of the Pages Router, and its
// prerender tells the two apart: it has that same name, while the home page
// is prerendered as `/`.
//
// A prerender with an empty shell prerenders nothing: the whole page waits
// for the request, and Next.js lists the route as rendered on request.
const prerendersByRoute = (
  build: BuildResult,
  routeOfPage: (id: string) => string,
  isRoute: RouteTest,
): Map<string, PrerenderOutput[]> => {
  const appRoutes = new Set(appRouterRoutes(build, isRoute));
  const emptyShells = new Set(build.emptyShells);
  const prerenders = build.outputs.prerenders.filter(
    ({ id }) => isRoute(id) && !emptyShells.has(id),
  );
  return Map.groupBy(prerenders, ({ id, parentOutputId }) =>
    id === parentOutputId && appRoutes.has(id)
      ? id
      : routeOfPage(parentOutputId),
  );
};

// The route handlers that a function serves. The routes manifest of the build
// lists every handler, also one that the outputs leave out. A handler that
// was prerendered and has no function is among the files. A metadata file in
// a dynamic segment is there under the name Next.js prerenders it by, with a
// dash for every value.
const handlersWithFunction = (
  build: BuildResult,
  files: readonly string[],
): string[] => {
  const prerendered = new Set(files);
  return build.handlerRoutes.filter(
    (route) =>
      !prerendered.has(route) && !prerendered.has(withPlaceholders(route)),
  );
};

/**
 * Sorts what a build lists by route: the functions, the prerenders and the
 * files that are routes, without the payloads Next.js lists beside them.
 * @param build - The outputs of one build.
 * @returns What the build lists, by route.
 */
const listingOf = (build: BuildResult): Listing => {
  const isRoute = routeTestOf(listedNames(build));
  const pages = pagesRouterRoutes(build, isRoute);
  const prerenders = prerendersByRoute(
    build,
    (id) => pages.get(id) ?? id,
    isRoute,
  );
  const files = routesOfStaticFiles(build, isRoute);
  const appRoutes = [
    ...appRouterRoutes(build, isRoute),
    ...handlersWithFunction(build, files),
  ];
  const served: readonly Served[] = [
    ...[...pages.values()].map((route): Served => [route, "pages"]),
    ...appRoutes.map((route): Served => [route, "app"]),
  ];
  return { files, prerenders, routers: new Map(served) };
};

export { listingOf };
