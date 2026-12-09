import type {
  BuildResult,
  FunctionOutput,
  PrerenderOutput,
  StaticFileOutput,
} from "./build-result.js";
import type { RouteTests, Router } from "./route-names.js";
import {
  routeTestsOf,
  withPlaceholders,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";
import path from "node:path";

// Tells a route from the payloads Next.js lists beside it.
type RouteTest = (name: string) => boolean;

// A route together with the router whose function or file serves it.
type Served = readonly [route: string, router: Router];

// What a build lists, by the route it belongs to.
interface Listing {
  /**
   * The routes that are a file below the `server` folder of the build, with
   * the router whose folder the file is in.
   */
  readonly files: ReadonlyMap<string, Router>;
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

// The routes that a function of the App Router serves.
const appFunctionRoutes = (build: BuildResult, isRoute: RouteTest): string[] =>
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

// The router whose folder below the `server` folder of the build holds a
// file; none for a file outside it, such as an asset.
const routerOfFile = (
  file: StaticFileOutput,
  build: BuildResult,
): Router | undefined => {
  const serverDir = path.join(build.distDir, "server") + path.sep;
  if (!file.filePath.startsWith(serverDir)) {
    return undefined;
  }
  const pagesRouterDir = path.join(serverDir, "pages") + path.sep;
  return file.filePath.startsWith(pagesRouterDir) ? "pages" : "app";
};

// Next.js before 16.5 hands a path of an App Router route with dynamic
// segments to an adapter as a plain file when the path is named like a
// metadata file: `/downloads/icon.png` of `/downloads/[file]`. The prerender
// manifest says which route the path belongs to. A file that is a path of
// its own route stays a route, and so does a metadata file that lies in a
// dynamic segment itself: it is prerendered once, with a dash for each value.
const ownerOfFile = (
  file: StaticFileOutput,
  build: BuildResult,
): string | undefined => {
  const owner = build.pathOwners[file.id];
  const isPathOfAnother =
    owner !== undefined &&
    withPlaceholders(owner) !== file.id &&
    routerOfFile(file, build) === "app";
  return isPathOfAnother ? owner : undefined;
};

// Such a file is a path of its route, as a prerender of that route would be.
const ownedPaths = (build: BuildResult): PrerenderOutput[] =>
  build.outputs.staticFiles.flatMap((file) => {
    const owner = ownerOfFile(file, build);
    return owner === undefined ? [] : [{ id: file.id, parentOutputId: owner }];
  });

// A page without server-side data in the Pages Router has no function and no
// prerender: it is only an HTML file among the static files. The same goes for
// some static metadata routes of the App Router, such as `/sitemap.xml`.
//
// Next.js writes both below the `server` folder of the build. Where exactly
// has moved between versions (`server/app` in 16.2, `server/route-cache`
// later), so the whole folder counts. Assets live elsewhere.
const routesOfStaticFiles = (
  build: BuildResult,
  tests: RouteTests,
): Map<string, Router> => {
  const served = build.outputs.staticFiles
    .filter((file) => ownerOfFile(file, build) === undefined)
    .flatMap((file): Served[] => {
      const router = routerOfFile(file, build);
      return router === undefined ? [] : [[file.id, router]];
    })
    .filter(([name, router]) => tests[router](name))
    .map(([name, router]): Served => [
      router === "pages" ? withoutLocale(name, build.locales) : name,
      router,
    ]);
  return new Map(served);
};

// A prerender names its route by the id of the function that renders it,
// which for a page of the Pages Router is not its route. A page of the App
// Router at `/index` has the id of the home page of the Pages Router, and its
// prerender tells the two apart: it has that same name, while the home page
// is prerendered as `/`.
//
// A prerender with an empty shell prerenders nothing: the whole page waits
// for the request, so the route is rendered on request, even where the route
// table of Next.js marks a route with dynamic segments as partly prerendered.
//
// The payloads of a prerender are those of the router of its function.
//
// A route of its own may be named like the payload of a path, as
// `/posts/one.rsc` is beside `/posts/one`, and the build still lists the
// payload under the route of the path. The prerender manifest tells the two
// apart: it names the payload of each path, and the route of each path. A
// value may name a path like that payload, as `one.rsc` does for
// `/posts/[slug]`, and that path belongs to the route.
const prerendersByRoute = (
  build: BuildResult,
  routeOfPage: (id: string) => string,
  tests: RouteTests,
): Map<string, PrerenderOutput[]> => {
  const appRoutes = new Set(appFunctionRoutes(build, tests.app));
  const appFunctions = new Set(
    [...build.outputs.appPages, ...build.outputs.appRoutes].map(({ id }) => id),
  );
  const emptyShells = new Set(build.emptyShells);
  const dataRoutes = new Set(build.dataRoutes);
  const routeOf = ({ id, parentOutputId }: PrerenderOutput): string =>
    id === parentOutputId && appRoutes.has(id)
      ? id
      : routeOfPage(parentOutputId);
  const isPayload = (prerender: PrerenderOutput): boolean =>
    dataRoutes.has(prerender.id) &&
    build.pathOwners[prerender.id] !== routeOf(prerender);
  const prerenders = [...build.outputs.prerenders, ...ownedPaths(build)].filter(
    (prerender) =>
      tests[appFunctions.has(prerender.parentOutputId) ? "app" : "pages"](
        prerender.id,
      ) &&
      !emptyShells.has(prerender.id) &&
      !isPayload(prerender),
  );
  return Map.groupBy(prerenders, routeOf);
};

// The route handlers that a function serves. The routes manifest of the build
// lists every handler, also one that the outputs leave out. A handler that
// was prerendered and has no function is among the files. A metadata file in
// a dynamic segment is there under the name Next.js prerenders it by, with a
// dash for every value.
const handlersWithFunction = (
  build: BuildResult,
  isFile: (route: string) => boolean,
): string[] =>
  build.handlerRoutes.filter(
    (route) => !isFile(route) && !isFile(withPlaceholders(route)),
  );

/**
 * Sorts what a build lists by route: the functions, the prerenders and the
 * files that are routes, without the payloads Next.js lists beside them.
 * @param build - The outputs of one build.
 * @returns What the build lists, by route.
 */
const listingOf = (build: BuildResult): Listing => {
  const named = new Set([...build.appRouterRoutes, ...build.renderedPaths]);
  const tests = routeTestsOf(listedNames(build), (name) => named.has(name));
  const pages = pagesRouterRoutes(build, tests.pages);
  const prerenders = prerendersByRoute(
    build,
    (id) => pages.get(id) ?? id,
    tests,
  );
  const files = routesOfStaticFiles(build, tests);
  const appRoutes = [
    ...appFunctionRoutes(build, tests.app),
    ...handlersWithFunction(build, (route) => files.has(route)),
  ];
  const served: readonly Served[] = [
    ...[...pages.values()].map((route): Served => [route, "pages"]),
    ...appRoutes.map((route): Served => [route, "app"]),
  ];
  return { files, prerenders, routers: new Map(served) };
};

export { listingOf };
