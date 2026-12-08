import type {
  BuildResult,
  FunctionOutput,
  PrerenderOutput,
} from "./build-result.js";
import type { Revalidate, Route, RouteMode } from "./lockfile.js";
import {
  hasDynamicSegment,
  isPublicRoute,
  isRouteName,
  toRouteName,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";
import path from "node:path";

// What classification knows about one route.
interface Evidence {
  /** Whether a function of the Pages Router serves the route. */
  readonly pagesRouter: boolean;
  readonly prerenders: readonly PrerenderOutput[];
  readonly route: string;
  readonly runsOnRequest: boolean;
}

// A function is named by its `pathname`, not by its `id`: on the edge runtime
// the id is the entry of the function, which is not a route. The pathname has
// the `basePath` of the config in front, which is not part of the route.
const nameOf = (output: FunctionOutput, build: BuildResult): string =>
  withoutBasePath(output.pathname, build.basePath);

const appRouterRoutes = (build: BuildResult): string[] =>
  [...build.outputs.appPages, ...build.outputs.appRoutes]
    .filter((output) => isRouteName(output.pathname))
    .map((output) => nameOf(output, build));

// On the Node.js runtime, where the id of a function is its name, the Pages
// Router does not name a function by its route. The name is the file of the
// page, so the home page is `/index`. With i18n the function is listed once
// more per locale, as the route with the locale in front. On the edge runtime
// the name is the route.
const pageRouteOf = (output: FunctionOutput, build: BuildResult): string => {
  const name = nameOf(output, build);
  if (name !== output.id) {
    return name;
  }
  const page = withoutLocale(name, build.locales);
  return page === name ? withoutIndex(name) : page;
};

// The route of every function of the Pages Router, by the id of the function.
const pagesRouterRoutes = (build: BuildResult): Map<string, string> =>
  new Map(
    [...build.outputs.pages, ...build.outputs.pagesApi]
      .filter((output) => isRouteName(output.pathname))
      .map((output): [string, string] => [
        output.id,
        pageRouteOf(output, build),
      ]),
  );

// A page without server-side data in the Pages Router has no function and no
// prerender: it is only an HTML file among the static files. The same goes for
// some static metadata routes of the App Router, such as `/sitemap.xml`.
//
// Next.js writes both below the `server` folder of the build. Where exactly
// has moved between versions (`server/app` in 16.2, `server/route-cache`
// later), so the whole folder counts. Assets live elsewhere.
const routesOfStaticFiles = (build: BuildResult): string[] => {
  const serverDir = path.join(build.distDir, "server") + path.sep;
  const pagesRouterDir = path.join(serverDir, "pages") + path.sep;
  return build.outputs.staticFiles
    .filter(
      (file) => isRouteName(file.id) && file.filePath.startsWith(serverDir),
    )
    .map((file) =>
      file.filePath.startsWith(pagesRouterDir)
        ? withoutLocale(file.id, build.locales)
        : file.id,
    );
};

// A dynamic-segment route has one entry for the route itself and one for each
// path rendered at build time. With i18n the route's own entry carries a
// locale, so both spellings count as the route itself.
const isPrerenderedPath = (
  prerender: PrerenderOutput,
  locales: readonly string[],
): boolean =>
  prerender.id !== prerender.parentOutputId &&
  withoutLocale(prerender.id, locales) !== prerender.parentOutputId;

// With `fallback: true`, the Pages Router has a page to serve while a path
// that was not rendered at build time is rendered. Next.js reports that page
// as the route's own entry and as revalidating every second, whatever the
// route does. It says nothing about how the route renders.
const isFallbackPage = (
  prerender: PrerenderOutput,
  evidence: Evidence,
  locales: readonly string[],
): boolean =>
  evidence.pagesRouter &&
  hasDynamicSegment(evidence.route) &&
  !isPrerenderedPath(prerender, locales);

const isPlainFile = (evidence: Evidence): boolean =>
  evidence.prerenders.length === 0 && !evidence.runsOnRequest;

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
    : evidence.prerenders
        .filter(
          (prerender) => !isFallbackPage(prerender, evidence, build.locales),
        )
        .map((prerender) => prerender.fallback?.initialRevalidate);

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
const isPartiallyPrerendered = (
  prerenders: readonly PrerenderOutput[],
): boolean =>
  prerenders.some(
    (prerender) => typeof prerender.fallback?.postponedState === "string",
  );

const modeOf = (
  evidence: Evidence,
  revalidate: Revalidate | undefined,
): RouteMode => {
  if (evidence.prerenders.length === 0 && evidence.runsOnRequest) {
    return "dynamic";
  }
  if (isPartiallyPrerendered(evidence.prerenders)) {
    return "ppr";
  }
  return revalidate === undefined ? "static" : "isr";
};

const countPaths = (
  evidence: Evidence,
  locales: readonly string[],
): number | undefined => {
  const isPrerendered = evidence.prerenders.length > 0;
  return isPrerendered && hasDynamicSegment(evidence.route)
    ? evidence.prerenders.filter((prerender) =>
        isPrerenderedPath(prerender, locales),
      ).length
    : undefined;
};

const classify = (evidence: Evidence, build: BuildResult): Route => {
  const revalidate = revalidateOf(evidence, build);
  return {
    mode: modeOf(evidence, revalidate),
    paths: countPaths(evidence, build.locales),
    revalidate,
    route: toRouteName(evidence.route),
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
  const pages = pagesRouterRoutes(build);
  const pagesRoutes = new Set(pages.values());
  const functionRoutes = new Set([...appRouterRoutes(build), ...pagesRoutes]);
  // A prerender names its route by the id of the function that renders it,
  // which for a page of the Pages Router is not its route.
  const prerendersByRoute = Map.groupBy(
    build.outputs.prerenders.filter((prerender) => isRouteName(prerender.id)),
    ({ parentOutputId }) => pages.get(parentOutputId) ?? parentOutputId,
  );
  const routes = new Set([
    ...functionRoutes,
    ...prerendersByRoute.keys(),
    ...routesOfStaticFiles(build),
  ]);
  return [...routes]
    .filter((route) => isPublicRoute(route))
    .toSorted()
    .map((route) =>
      classify(
        {
          pagesRouter: pagesRoutes.has(route),
          prerenders: prerendersByRoute.get(route) ?? [],
          route,
          runsOnRequest: functionRoutes.has(route),
        },
        build,
      ),
    );
};

export { classifyRoutes };
