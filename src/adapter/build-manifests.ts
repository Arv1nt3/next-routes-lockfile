import { isMapping, isRecord, isRouteName } from "../shared/guards.js";
import type { EdgeRoutes } from "../core/build-result.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

// Next.js writes these files into the build directory before it calls an
// adapter, in every supported version and with both bundlers: the
// middleware manifest in every build, the routes manifest of the App Router
// when the app has an `app` folder.
const EDGE_MANIFEST: readonly string[] = ["server", "middleware-manifest.json"];
const APP_ROUTES_MANIFEST: readonly string[] = [
  "app-path-routes-manifest.json",
];
// How the middleware manifest starts the name of a function of the Pages
// Router. Only those are listed there by their route.
const PAGES_ROUTER_ENTRY = "pages/";
// How the routes manifest names a file under `app`: by its path without the
// extension, as `/blog/[slug]/page` or `/sitemap.xml/route`. Every
// manifest of every supported version that was looked at names them so. A
// folder name can hold a line or paragraph separator, so `.` takes those too.
const APP_FILE = /^\/(?:.*\/)?(?:page|route)$/su;
// How the routes manifest ends the name of the file of a route handler.
const HANDLER_FILE = "/route";
const NO_EDGE_ROUTES: EdgeRoutes = {};

const readManifest = async (
  distDir: string,
  segments: readonly string[],
): Promise<unknown> => {
  const text = await readTextIfPresent(path.join(distDir, ...segments));
  if (text === undefined) {
    return undefined;
  }
  const manifest: unknown = JSON.parse(text);
  return manifest;
};

const edgeRouteOf = ([route, entry]: readonly [
  string,
  unknown,
]): readonly (readonly [string, string])[] => {
  const name = isRecord(entry) ? entry["name"] : undefined;
  const isPagesRouterEntry =
    typeof name === "string" && name.startsWith(PAGES_ROUTER_ENTRY);
  return isPagesRouterEntry && isRouteName(route) ? [[name, route]] : [];
};

/**
 * Picks the routes of the edge functions of the Pages Router out of a
 * middleware manifest. Next.js writes the manifest, so nothing in it is taken
 * for granted: whatever does not look as expected is left out, such as a list
 * where a mapping of routes belongs, or a name that is not a route.
 * @param manifest - The parsed `middleware-manifest.json` of a build.
 * @returns The route of each of those functions, by the id of its output.
 */
const edgeRoutesOf = (manifest: unknown): EdgeRoutes => {
  const functions = isRecord(manifest) ? manifest["functions"] : undefined;
  if (!isMapping(functions)) {
    return NO_EDGE_ROUTES;
  }
  const routes = Object.entries(functions).flatMap(
    (entry: readonly [string, unknown]) => edgeRouteOf(entry),
  );
  return Object.fromEntries(routes);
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
    const named = APP_FILE.test(file) && isRouteName(route);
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
 * @param distDir - Absolute path of the build directory.
 * @returns The route of each function, by the id of its output. Empty for a
 * build without the manifest.
 */
const readEdgeRoutes = async (distDir: string): Promise<EdgeRoutes> =>
  edgeRoutesOf(await readManifest(distDir, EDGE_MANIFEST));

/**
 * Reads the routes of the App Router.
 *
 * The outputs an adapter receives list a route beside the payloads it is
 * fetched with, and a route may be named like one of those payloads. Next.js
 * 16.2 also leaves a route handler out of them when it is named like a
 * metadata file, such as `/sitemap.xml`, and runs on request. The routes
 * manifest of the build lists every route by its name.
 * @param distDir - Absolute path of the build directory.
 * @returns The routes. Empty for a build without the manifest, such as an
 * app without an `app` folder.
 */
const readAppRoutes = async (distDir: string): Promise<AppRoutes> =>
  appRoutesOf(await readManifest(distDir, APP_ROUTES_MANIFEST));

export { appRoutesOf, edgeRoutesOf, readAppRoutes, readEdgeRoutes };
