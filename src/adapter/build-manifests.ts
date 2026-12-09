import type { EdgeRoutes } from "../core/build-result.js";
import { isRecord } from "../shared/guards.js";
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
  return typeof name === "string" && name.startsWith(PAGES_ROUTER_ENTRY)
    ? [[name, route]]
    : [];
};

/**
 * Picks the routes of the edge functions of the Pages Router out of a
 * middleware manifest. Next.js writes the manifest, so nothing in it is taken
 * for granted: whatever does not look as expected is left out.
 * @param manifest - The parsed `middleware-manifest.json` of a build.
 * @returns The route of each of those functions, by the id of its output.
 */
const edgeRoutesOf = (manifest: unknown): EdgeRoutes => {
  const functions = isRecord(manifest) ? manifest["functions"] : undefined;
  if (!isRecord(functions)) {
    return NO_EDGE_ROUTES;
  }
  const routes = Object.entries(functions).flatMap(
    (entry: readonly [string, unknown]) => edgeRouteOf(entry),
  );
  return Object.fromEntries(routes);
};

const handlerRouteOf = ([file, route]: readonly [
  string,
  unknown,
]): readonly string[] =>
  file.endsWith(HANDLER_FILE) && typeof route === "string" ? [route] : [];

/**
 * Picks the routes of the route handlers out of the routes manifest of the
 * App Router, which gives the route of every file under `app`.
 * @param manifest - The parsed `app-path-routes-manifest.json` of a build.
 * @returns The routes of the route handlers.
 */
const handlerRoutesOf = (manifest: unknown): readonly string[] =>
  isRecord(manifest)
    ? Object.entries(manifest).flatMap((entry: readonly [string, unknown]) =>
        handlerRouteOf(entry),
      )
    : [];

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
 * Reads the routes of the route handlers of the App Router.
 *
 * Next.js 16.2 leaves a route handler out of the outputs of an adapter when
 * it is named like a metadata file, such as `/sitemap.xml`, and runs on
 * request. The routes manifest of the build still lists it.
 * @param distDir - Absolute path of the build directory.
 * @returns The routes of the route handlers. Empty for a build without the
 * manifest, such as an app without an `app` folder.
 */
const readHandlerRoutes = async (distDir: string): Promise<readonly string[]> =>
  handlerRoutesOf(await readManifest(distDir, APP_ROUTES_MANIFEST));

export { edgeRoutesOf, handlerRoutesOf, readEdgeRoutes, readHandlerRoutes };
