// How Next.js names what a build produced, and how those names become the
// routes of a lockfile.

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
const INDEX = "/index";
const ROOT = "/";
const WHITESPACE = /\s/gu;

// Takes a leading part off a name: `/docs` off `/docs/news` leaves `/news`,
// and off `/docs` it leaves `/`. A name that does not start with that part
// gives nothing.
const withoutPrefix = (name: string, prefix: string): string | undefined => {
  if (name === prefix) {
    return ROOT;
  }
  return name.startsWith(`${prefix}/`) ? name.slice(prefix.length) : undefined;
};

/**
 * Tells a route from the other entries Next.js lists for it. A page is listed
 * several times: once as itself, and again for each payload the client router
 * fetches (`.rsc`, segment prefetches that also end in `.rsc`, and
 * `/_next/data/<build id>/*.json`). Only the first is a route.
 * @param name - The name of an output.
 * @returns Whether the name is that of a route.
 */
const isRouteName = (name: string): boolean =>
  !name.endsWith(RSC_SUFFIX) && !name.includes(DATA_ROUTE_MARKER);

/**
 * Tells a route that people visit from one that Next.js adds on its own.
 * @param route - The route.
 * @returns Whether the route belongs in a lockfile.
 */
const isPublicRoute = (route: string): boolean => !INTERNAL_ROUTES.has(route);

/**
 * Tells whether a route stands for many paths, as `/blog/[slug]` does.
 * @param route - The route.
 * @returns Whether the route has a dynamic segment.
 */
const hasDynamicSegment = (route: string): boolean =>
  route.includes(DYNAMIC_SEGMENT_START);

/**
 * Takes the `basePath` of the config off a pathname. Next.js puts it in front
 * of the pathname of every output, and a route is named without it, as the
 * `app` and `pages` folders name it.
 * @param pathname - The pathname of an output.
 * @param basePath - The `basePath` of the config; empty without one.
 * @returns The pathname inside the app.
 */
const withoutBasePath = (pathname: string, basePath: string): string =>
  withoutPrefix(pathname, basePath) ?? pathname;

/**
 * Takes the locale off a name. Pages Router i18n emits every page once per
 * locale (`/en/about`, `/fr/about`), and the lockfile keeps one line for the
 * page itself.
 * @param name - The name of an output.
 * @param locales - The locales of the i18n config; empty without one.
 * @returns The name without a locale in front.
 */
const withoutLocale = (name: string, locales: readonly string[]): string =>
  locales
    .map((locale) => withoutPrefix(name, `/${locale}`))
    .find((rest) => rest !== undefined) ?? name;

/**
 * Gives the route of a page of the Pages Router. Next.js names such a page by
 * its file, so the home page is `/index`, and a page that really is at
 * `/index` is `/index/index`: one leading `/index` is never part of the
 * route. A route with a dynamic segment is named as it is.
 * @param name - The name Next.js gives the page.
 * @returns The route of the page.
 */
const withoutIndex = (name: string): string =>
  hasDynamicSegment(name) ? name : (withoutPrefix(name, INDEX) ?? name);

/**
 * Makes a route fit on a line of a lockfile. A line separates its fields with
 * spaces, so a route cannot hold any.
 * @param route - The route.
 * @returns The route with its white space percent-encoded.
 */
const toRouteName = (route: string): string =>
  route.replaceAll(WHITESPACE, (space) => encodeURIComponent(space));

export {
  hasDynamicSegment,
  isPublicRoute,
  isRouteName,
  toRouteName,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
};
