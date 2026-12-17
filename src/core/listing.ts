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

// Pages with no server-side data and some metadata handlers have only a
// file. Next.js before 16.5 also lists a rendered path as a file when it
// looks like metadata, as /downloads/icon.png for /downloads/[file].
// Require an independent declaration or function before assigning that
// file to another route. A metadata file with a dash for every parameter
// keeps its own name.
const staticFilesOf = (
  build: BuildResult,
  tests: RouteTests,
  hasAppRoute: RouteTest,
): {
  readonly files: Map<string, Router>;
  readonly paths: readonly PrerenderOutput[];
} => {
  const files = new Map<string, Router>();
  const paths: PrerenderOutput[] = [];
  for (const file of build.outputs.staticFiles) {
    const { id } = file;
    const router = routerOfFile(file, build);
    const owner = build.pathOwners[id];
    if (
      router === "app" &&
      owner !== undefined &&
      withPlaceholders(owner) !== id &&
      hasAppRoute(owner)
    ) {
      paths.push({ id, parentOutputId: owner });
    } else if (router !== undefined && tests[router](id)) {
      files.set(
        router === "pages" ? withoutLocale(id, build.locales) : id,
        router,
      );
    }
  }
  return { files, paths };
};

const listedIn = (names: readonly string[]): RouteTest => {
  const listed = new Set(names);
  return (name) => listed.has(name);
};

interface Sources {
  readonly appFunctions: RouteTest;
  readonly appRoutes: RouteTest;
  readonly dataRoutes: RouteTest;
  readonly emptyShells: RouteTest;
  readonly ownerOf: (id: string) => string | undefined;
  readonly rendered: RouteTest;
  readonly routeOfPage: (id: string) => string | undefined;
  readonly tests: RouteTests;
}

// A Pages function can have the id of an App payload. Prefer that function
// when the App Router has no route there.
const isApp = (parent: string, sources: Sources): boolean =>
  sources.appFunctions(parent) &&
  (sources.appRoutes(parent) || sources.routeOfPage(parent) === undefined);

// An App page at /index has the id of the Pages home page. Their
// prerenders tell them apart, as /index and / respectively.
const routeOf = (
  { id, parentOutputId }: PrerenderOutput,
  sources: Sources,
): string =>
  id === parentOutputId && sources.appRoutes(id)
    ? id
    : (sources.routeOfPage(parentOutputId) ?? parentOutputId);

// An empty shell leaves the entire App page to the request. That says
// nothing about a Pages route that shares an id with an App payload.
// Within the App Router, an explicit owner tells a rendered path from
// another page's payload that happens to have the same name.
const isPrerender = (prerender: PrerenderOutput, sources: Sources): boolean => {
  const { id, parentOutputId } = prerender;
  if (!isApp(parentOutputId, sources)) {
    return sources.tests.pages(id);
  }
  if (sources.emptyShells(id)) {
    return false;
  }
  const owner = sources.ownerOf(id);
  if (owner !== undefined) {
    return owner === routeOf(prerender, sources);
  }
  return (
    !sources.dataRoutes(id) &&
    (sources.tests.app(id, parentOutputId) ||
      (sources.rendered(id) && sources.routeOfPage(id) === undefined))
  );
};

const prerendersByRoute = (
  entries: readonly PrerenderOutput[],
  sources: Sources,
): Map<string, PrerenderOutput[]> =>
  Map.groupBy(
    entries.filter((entry) => isPrerender(entry, sources)),
    (entry) => routeOf(entry, sources),
  );

// The route handlers that a function serves. The routes manifest of the build
// lists every handler, also one that the outputs leave out. A handler that
// was prerendered and has no function is among the files. A metadata file in
// a dynamic segment is there under the name Next.js prerenders it by, with a
// dash for every value. A literal dash can also belong to a different
// handler, so consult the path owner before treating the file as an alias.
const handlersWithFunction = (
  build: BuildResult,
  isFile: (route: string) => boolean,
): string[] => {
  const handlers = new Set(build.handlerRoutes);
  return build.handlerRoutes.filter((route) => {
    if (isFile(route)) {
      return false;
    }
    const file = withPlaceholders(route);
    const owner = build.pathOwners[file];
    const isAlias = owner === undefined ? !handlers.has(file) : owner === route;
    return !isFile(file) || !isAlias;
  });
};

/**
 * Sorts what a build lists by route: the functions, the prerenders and the
 * files that are routes, without the payloads Next.js lists beside them.
 * @param build - The outputs of one build.
 * @returns What the build lists, by route.
 */
const listingOf = (build: BuildResult): Listing => {
  const named = listedIn(build.appRouterRoutes);
  const tests = routeTestsOf(listedNames(build), named);
  const pages = pagesRouterRoutes(build, tests.pages);
  const functions = appFunctionRoutes(build, tests.app);
  const { files, paths } = staticFilesOf(
    build,
    tests,
    listedIn([...functions, ...build.appRouterRoutes]),
  );
  const { appPages, appRoutes: handlers } = build.outputs;
  const prerenders = prerendersByRoute(
    [...build.outputs.prerenders, ...paths],
    {
      appFunctions: listedIn([...appPages, ...handlers].map(({ id }) => id)),
      appRoutes: listedIn(functions),
      dataRoutes: listedIn(build.dataRoutes),
      emptyShells: listedIn(build.emptyShells),
      ownerOf: (id) => build.pathOwners[id],
      rendered: listedIn(build.renderedPaths),
      routeOfPage: (id) => pages.get(id),
      tests,
    },
  );
  const appRoutes = [
    ...functions,
    ...handlersWithFunction(build, (route) => files.has(route)),
  ];
  const served: readonly Served[] = [
    ...[...pages.values()].map((route): Served => [route, "pages"]),
    ...appRoutes.map((route): Served => [route, "app"]),
  ];
  return { files, prerenders, routers: new Map(served) };
};

export { listingOf };
