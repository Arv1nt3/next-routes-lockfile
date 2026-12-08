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
}

/**
 * What a prerender serves before any revalidation. The entry a route with
 * dynamic segments has for itself carries one only when there is a page to
 * serve for a path that was not rendered: the shell of a partially
 * prerendered route, or the fallback page of the Pages Router.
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
  /** The `basePath` of the config; empty without one. */
  readonly basePath: string;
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

export type {
  BuildOutputs,
  BuildResult,
  FunctionOutput,
  PrerenderFallback,
  PrerenderOutput,
  RevalidateTimes,
  StaticFileOutput,
};
