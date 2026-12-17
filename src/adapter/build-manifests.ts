import type { EdgeRoutes, FunctionOutput } from "../core/build-result.js";
import { isMapping, isRecord, isRouteName } from "../shared/guards.js";
import { CHECK_AGAIN } from "../shared/check-command.js";
import type { Manifests } from "../shared/build-identity.js";

// How the middleware manifest starts the name of a function of the Pages
// Router. Only those are listed there by their route.
const PAGES_ROUTER_ENTRY = "pages/";
const EDGE_ENTRY = /^(?:app|pages)\/./su;
const APP = "app-path-routes-manifest.json";
const SOURCES = "server/app-paths-manifest.json";
const MIDDLEWARE = "server/middleware-manifest.json";
const ROUTES = "routes-manifest.json";
// How the routes manifest names a file under `app`: by its path without the
// extension, as `/blog/[slug]/page` or `/sitemap.xml/route`. Every
// manifest of every supported version that was looked at names them so.
const APP_FILE = /\/(?:page|route)$/u;
// How the routes manifest ends the name of the file of a route handler.
const HANDLER_FILE = "/route";
const NO_EDGE_ROUTES: EdgeRoutes = {};

const cannotUse = (file: string, reason: string): never => {
  throw new SyntaxError(
    `Cannot use ${file}. ${reason} The route list cannot be verified. Check that no build step changes the manifests. ${CHECK_AGAIN}`,
  );
};

const parseManifest = (text: string, file: string): unknown => {
  try {
    const manifest: unknown = JSON.parse(text);
    return manifest;
  } catch {
    return cannotUse(file, "The file is not valid JSON.");
  }
};

type Mapping = Readonly<Record<string, unknown>>;

const readManifest = (
  text: string | undefined,
  file: string,
): Mapping | undefined => {
  if (text === undefined) {
    return undefined;
  }
  const manifest = parseManifest(text, file);
  return isMapping(manifest)
    ? manifest
    : cannotUse(file, "Expected an object.");
};

const invalidFunctions = (): never =>
  cannotUse(
    MIDDLEWARE,
    "Expected a functions mapping with a valid route and entry name for each edge function.",
  );

const isEdgeName = (name: unknown): name is string =>
  typeof name === "string" && EDGE_ENTRY.test(name) && isRouteName(`/${name}`);

const routesOfFunctions = (
  functions: Mapping,
  onInvalid?: () => void,
): EdgeRoutes => {
  const routes = new Map<string, string>();
  for (const [route, entry] of Object.entries(functions)) {
    const name = isRecord(entry) ? entry["name"] : undefined;
    if (!isRouteName(route) || !isEdgeName(name) || routes.has(name)) {
      onInvalid?.();
    } else if (name.startsWith(PAGES_ROUTER_ENTRY)) {
      routes.set(name, route);
    }
  }
  return Object.fromEntries(routes);
};

/**
 * Picks the routes of the edge functions of the Pages Router out of a
 * middleware manifest. Next.js writes the manifest, so nothing in it is taken
 * for granted: whatever does not look as expected is left out, such as a list
 * where a mapping of routes belongs, or a name that is not a route.
 * @param manifest - The parsed `middleware-manifest.json` of a build.
 * @param onInvalid - Recording refuses incomplete or ambiguous evidence.
 * @returns The route of each of those functions, by the id of its output.
 */
const edgeRoutesOf = (
  manifest: unknown,
  onInvalid?: () => void,
): EdgeRoutes => {
  const functions = isRecord(manifest) ? manifest["functions"] : undefined;
  if (!isMapping(functions)) {
    onInvalid?.();
    return NO_EDGE_ROUTES;
  }
  return routesOfFunctions(functions, onInvalid);
};

/** What the routes manifest of the App Router says. */
interface AppRoutes {
  /** The routes of the route handlers. */
  readonly handlers: readonly string[];
  /** Every route: pages and route handlers. */
  readonly routes: readonly string[];
}

/**
 * Picks the routes out of the routes manifest of the App Router, which gives
 * the route of every file under `app` that is a page or a route handler.
 * Whatever does not look as expected is left out.
 * @param manifest - The parsed `app-path-routes-manifest.json` of a build.
 * @returns Every route, and the routes of the route handlers among them.
 */
const appRoutesOf = (manifest: unknown): AppRoutes => {
  const handlers: string[] = [];
  const routes: string[] = [];
  for (const [file, route] of Object.entries(
    isMapping(manifest) ? manifest : {},
  )) {
    const named =
      isRouteName(file) && APP_FILE.test(file) && isRouteName(route);
    if (named) {
      routes.push(route);
    }
    if (named && file.endsWith(HANDLER_FILE)) {
      handlers.push(route);
    }
  }
  return { handlers, routes };
};

/**
 * Reads the routes of the edge functions of the Pages Router.
 *
 * The outputs an adapter receives name such a function by its pathname, which
 * for an index file is its route in some versions of Next.js and the name of
 * its file in others, and differs between the two bundlers. The middleware
 * manifest of the build lists each function under its route.
 * @param manifests - The files captured for this build.
 * @param pages - The functions and API routes of the Pages Router.
 * @returns The route of each function, by the id of its output. Empty for a
 * build without the manifest.
 */
const readEdgeRoutes = (
  manifests: Manifests,
  pages: readonly FunctionOutput[] = [],
): EdgeRoutes => {
  const manifest = readManifest(manifests.middleware, MIDDLEWARE);
  const routes =
    manifest === undefined
      ? NO_EDGE_ROUTES
      : edgeRoutesOf(manifest, invalidFunctions);
  if (
    pages.some(
      ({ id }) => id.startsWith(PAGES_ROUTER_ENTRY) && routes[id] === undefined,
    )
  ) {
    return invalidFunctions();
  }
  return routes;
};

const appRouterOf = (text: string | undefined): boolean | undefined => {
  const manifest = readManifest(text, ROUTES);
  if (manifest === undefined) {
    return undefined;
  }
  const type = manifest["appType"];
  if (type === "pages") {
    return false;
  }
  if (type === "app" || type === "hybrid") {
    return true;
  }
  return cannotUse(ROUTES, "Expected appType to be app, hybrid or pages.");
};

// The two App manifests name the same source files. A lost declaration can
// otherwise go unnoticed when Next.js also omits a handler from its outputs.
const checkSources = (
  files: readonly string[],
  text: string | undefined,
): void => {
  const sources = readManifest(text, SOURCES);
  if (
    sources !== undefined &&
    (Object.keys(sources).length !== files.length ||
      files.some(
        (file) => typeof sources[file] !== "string" || sources[file] === "",
      ))
  ) {
    cannotUse(
      SOURCES,
      "Its App entries disagree with app-path-routes-manifest.json.",
    );
  }
};

const checkAppRouter = (
  files: readonly string[],
  hasApp: boolean,
  text: string | undefined,
): void => {
  const declared = appRouterOf(text);
  if (files.length === 0 && (hasApp || declared === true)) {
    cannotUse(APP, "The build uses the App Router but lists no App routes.");
  }
  if (files.length > 0 && declared === false) {
    cannotUse(APP, "A Pages-only build cannot declare App routes.");
  }
};

/**
 * Reads the routes of the App Router.
 *
 * The outputs an adapter receives list a route beside the payloads it is
 * fetched with, and a route may be named like one of those payloads. Next.js
 * 16.2 also leaves a route handler out of them when it is named like a
 * metadata file, such as `/sitemap.xml`, and runs on request. The routes
 * manifest of the build lists every route by its name.
 * @param manifests - The files captured for this build.
 * @param hasApp - Whether the build outputs also show App functions.
 * @returns The routes. Empty for a build without the manifest, such as an
 * app without an `app` folder.
 */
const readAppRoutes = (manifests: Manifests, hasApp = false): AppRoutes => {
  const app = readManifest(manifests.app, APP) ?? {};
  const files = Object.keys(app);
  const result = appRoutesOf(app);
  if (files.length !== result.routes.length) {
    return cannotUse(APP, "Expected a route for every page and route handler.");
  }
  checkSources(files, manifests.appPaths);
  checkAppRouter(files, hasApp, manifests.routes);
  return result;
};

export { appRoutesOf, edgeRoutesOf, readAppRoutes, readEdgeRoutes };
