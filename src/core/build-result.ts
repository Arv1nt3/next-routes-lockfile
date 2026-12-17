// What a build of Next.js reports, reduced to what says how routes render.

/** A page or route handler that Next.js runs on request. */
interface FunctionOutput {
  /**
   * Names the output. On the Node.js runtime it is the route, or for the Pages
   * Router the file of the page, where the home page is `/index`. On the edge
   * runtime it is the entry of the function, such as `app/blog/page`.
   */
  readonly id: string;
  /**
   * What a request asks for, on both runtimes: the `basePath` of the config,
   * then the same as the id on the Node.js runtime, or the route on the edge
   * runtime.
   */
  readonly pathname: string;
  /**
   * The file the function was built from, as Next.js names it. A page of the
   * Pages Router and its copies per locale share it: `fr/offers` for
   * `/fr/offers`, `/en/fr/offers` and `/fr/fr/offers`.
   */
  readonly sourcePage: string;
}

/**
 * What a prerender serves before any revalidation. The entry a route with
 * dynamic segments has for itself carries one only when there is a page to
 * serve for a path that was not rendered: the shell of a partially
 * prerendered route, or the fallback page of the Pages Router.
 */
interface PrerenderFallback {
  /** Absolute path of the file with what is served, when there is one. */
  readonly filePath?: string | undefined;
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

/**
 * The route of every function on the edge runtime, by the id of its output.
 */
type EdgeRoutes = Readonly<Record<string, string>>;

/**
 * The source routes the prerender manifest identifies, by rendered path.
 * A null or invalid `srcRoute` leaves no entry. In particular, a page of
 * the Pages Router may have a rendered path without a named owner.
 */
type PathOwners = Readonly<Record<string, string>>;

/** One `next build`, as far as classification needs it. */
interface BuildResult {
  /**
   * Every route of the App Router, pages and route handlers alike, from the
   * routes manifest of the build. A route may be named like a payload that
   * Next.js lists beside another route, as `/guide.rsc` is; only this list
   * tells them apart.
   */
  readonly appRouterRoutes: readonly string[];
  /** The `basePath` of the config; empty without one. */
  readonly basePath: string;
  /**
   * The payloads that the client router fetches for the paths rendered at
   * build time, from the prerender manifest of the build. A route of its own
   * may be named like one, as `/posts/one.rsc` is beside `/posts/one`, and
   * the build then lists the payload under the route of the path.
   */
  readonly dataRoutes: readonly string[];
  /** Absolute path of the build directory: `.next`, or the configured `distDir`. */
  readonly distDir: string;
  /**
   * From the middleware manifest of the build. The outputs name an index file
   * of the Pages Router on the edge runtime by its file or by its route,
   * depending on the version of Next.js and on the bundler, and only this
   * manifest says which.
   */
  readonly edgeRoutes: EdgeRoutes;
  /**
   * Ids of the prerenders that left the whole page to render on request:
   * their shell is an empty file.
   */
  readonly emptyShells: readonly string[];
  /**
   * The routes of the route handlers of the App Router, from the routes
   * manifest of the build. Next.js 16.2 leaves a handler named like a
   * metadata file, such as `/sitemap.xml`, out of the outputs when it runs
   * on request.
   */
  readonly handlerRoutes: readonly string[];
  /** Locales of the Pages Router i18n config; empty without one. */
  readonly locales: readonly string[];
  readonly outputs: BuildOutputs;
  /**
   * From the prerender manifest of the build. Next.js before 16.5 hands a
   * rendered path named like a metadata file, such as `/downloads/icon.png`
   * of `/downloads/[file]`, to an adapter as a plain file of its own; only
   * this says which route it belongs to.
   */
  readonly pathOwners: PathOwners;
  /**
   * Every path that Next.js rendered at build time, from the prerender
   * manifest of the build. A value may make a path look like a payload or
   * like a route with dynamic segments, as `one.rsc` makes
   * `/chapters/one.rsc` and `[group]` makes `/catalog/first/[group]`; only
   * this list tells a path from the other entries Next.js lists.
   */
  readonly renderedPaths: readonly string[];
  /**
   * From the prerender manifest of the build. Read where the outputs do not
   * say how often something is rendered again: for a route that is a plain
   * file, and for a prerender without a page of its own.
   */
  readonly revalidateTimes: RevalidateTimes;
}

export type {
  BuildOutputs,
  BuildResult,
  EdgeRoutes,
  FunctionOutput,
  PathOwners,
  PrerenderFallback,
  PrerenderOutput,
  RevalidateTimes,
  StaticFileOutput,
};
