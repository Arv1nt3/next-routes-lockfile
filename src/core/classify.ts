import type { Revalidate, Route, RouteMode } from "./lockfile.js";
import path from "node:path";

/** A page or route handler that Next.js runs on request. */
interface FunctionOutput {
  /**
   * Names the output. On the Node.js runtime it is the route. On the edge
   * runtime it is the entry of the function, such as `app/blog/page`.
   */
  readonly id: string;
  /** The route as a request names it, on both runtimes. */
  readonly pathname: string;
}

/**
 * What a prerender serves before any revalidation. The placeholder entry of a
 * dynamic-segment route has none unless the route is partially prerendered.
 */
interface PrerenderFallback {
  /** Seconds between revalidations, or `false` for a page that never revalidates. */
  readonly initialRevalidate?: number | false;
  /** Set when part of the page is left to render on request. */
  readonly postponedState?: string | undefined;
}

/** A page, or one path of a page, rendered at build time. */
interface PrerenderOutput {
  readonly fallback?: PrerenderFallback;
  readonly id: string;
  /** The route this output belongs to, for example `/blog/[slug]` for `/blog/a`. */
  readonly parentOutputId: string;
}

/** A file Next.js serves as it is. */
interface StaticFileOutput {
  readonly filePath: string;
  readonly id: string;
}

/** The outputs of a build that say how routes render. */
interface BuildOutputs {
  readonly appPages: readonly FunctionOutput[];
  readonly appRoutes: readonly FunctionOutput[];
  readonly pages: readonly FunctionOutput[];
  readonly pagesApi: readonly FunctionOutput[];
  readonly prerenders: readonly PrerenderOutput[];
  readonly staticFiles: readonly StaticFileOutput[];
}

/**
 * Seconds between revalidations, by route, for the routes that Next.js
 * rendered at build time. A route that never revalidates has no entry.
 */
type RevalidateTimes = Readonly<Record<string, number>>;

/** One `next build`, as far as classification needs it. */
interface BuildResult {
  /** Absolute path of the build directory: `.next`, or the configured `distDir`. */
  readonly distDir: string;
  /** Locales of the Pages Router i18n config; empty without one. */
  readonly locales: readonly string[];
  readonly outputs: BuildOutputs;
  /**
   * From the prerender manifest of the build. Read only for a route that is a
   * plain file, because the outputs do not say how often such a file is
   * rendered again.
   */
  readonly revalidateTimes: RevalidateTimes;
}

// What classification knows about one route.
interface Evidence {
  readonly prerenders: readonly PrerenderOutput[];
  readonly route: string;
  readonly runsOnRequest: boolean;
}

// Error pages and other outputs Next.js adds on its own. No one visits them
// as routes, so they do not belong in the lockfile.
const INTERNAL_ROUTES: ReadonlySet<string> = new Set([
  "/404",
  "/500",
  "/_error",
  "/_global-error",
  "/_not-found",
]);
const RSC_SUFFIX = ".rsc";
const DATA_ROUTE_MARKER = "/_next/data/";
const DYNAMIC_SEGMENT_START = "[";
const WHITESPACE = /\s/gu;
const ROOT = "/";

// Next.js lists a page several times: once as itself, and again for each
// payload the client router fetches (`.rsc`, segment prefetches that also end
// in `.rsc`, and `/_next/data/<build id>/*.json`). Only the first is a route.
const isRouteName = (name: string): boolean =>
  !name.endsWith(RSC_SUFFIX) && !name.includes(DATA_ROUTE_MARKER);

const isPublicRoute = (route: string): boolean => !INTERNAL_ROUTES.has(route);

// Pages Router i18n emits every page once per locale (`/en/about`,
// `/fr/about`). The lockfile keeps one line for the page itself.
const withoutLocale = (id: string, locales: readonly string[]): string => {
  const prefix = locales
    .map((locale) => `/${locale}`)
    .find((candidate) => id === candidate || id.startsWith(`${candidate}/`));
  if (prefix === undefined) {
    return id;
  }
  return id === prefix ? ROOT : id.slice(prefix.length);
};

// A lockfile line separates its fields with spaces, so a route cannot hold any.
const toRouteName = (id: string): string =>
  id.replaceAll(WHITESPACE, (space) => encodeURIComponent(space));

// A function is named by its `pathname`, not by its `id`: on the edge runtime
// the id is the entry of the function, which is not a route.
const routesOfFunctions = (build: BuildResult): string[] => {
  const { appPages, appRoutes, pages, pagesApi } = build.outputs;
  const appRouter = [...appPages, ...appRoutes].map(
    (output) => output.pathname,
  );
  const pagesRouter = [...pages, ...pagesApi].map((output) =>
    withoutLocale(output.pathname, build.locales),
  );
  return [...appRouter, ...pagesRouter].filter((name) => isRouteName(name));
};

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

const groupByRoute = (
  prerenders: readonly PrerenderOutput[],
): ReadonlyMap<string, readonly PrerenderOutput[]> =>
  Map.groupBy(
    prerenders.filter((prerender) => isRouteName(prerender.id)),
    (prerender) => prerender.parentOutputId,
  );

// A dynamic-segment route has one entry for the route itself and one for each
// path rendered at build time. With i18n the route's own entry carries a
// locale, so both spellings count as the route itself.
const isPrerenderedPath = (
  prerender: PrerenderOutput,
  locales: readonly string[],
): boolean =>
  prerender.id !== prerender.parentOutputId &&
  withoutLocale(prerender.id, locales) !== prerender.parentOutputId;

const isPlainFile = (evidence: Evidence): boolean =>
  evidence.prerenders.length === 0 && !evidence.runsOnRequest;

// A prerender says how often it revalidates. A metadata file of the App
// Router, such as `/sitemap.xml`, does not: Next.js hands it to an adapter as
// a plain file even when it is rendered again from time to time. How often is
// then only in the prerender manifest.
const intervalsOf = (
  evidence: Evidence,
  revalidateTimes: RevalidateTimes,
): readonly (number | false | undefined)[] =>
  isPlainFile(evidence)
    ? [revalidateTimes[evidence.route]]
    : evidence.prerenders.map(
        (prerender) => prerender.fallback?.initialRevalidate,
      );

const revalidateOf = (
  evidence: Evidence,
  revalidateTimes: RevalidateTimes,
): Revalidate | undefined => {
  const seconds = intervalsOf(evidence, revalidateTimes).filter(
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
  return isPrerendered && evidence.route.includes(DYNAMIC_SEGMENT_START)
    ? evidence.prerenders.filter((prerender) =>
        isPrerenderedPath(prerender, locales),
      ).length
    : undefined;
};

const classify = (evidence: Evidence, build: BuildResult): Route => {
  const revalidate = revalidateOf(evidence, build.revalidateTimes);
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
  const prerendersByRoute = groupByRoute(build.outputs.prerenders);
  const functionRoutes = new Set(routesOfFunctions(build));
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
          prerenders: prerendersByRoute.get(route) ?? [],
          route,
          runsOnRequest: functionRoutes.has(route),
        },
        build,
      ),
    );
};

export { classifyRoutes };
export type {
  BuildOutputs,
  BuildResult,
  FunctionOutput,
  PrerenderFallback,
  PrerenderOutput,
  RevalidateTimes,
  StaticFileOutput,
};
