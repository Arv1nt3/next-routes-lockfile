// How Next.js names what a build produced, and how those names become the
// routes of a lockfile.

/** Which of the two routers of Next.js serves a route. */
type Router = "app" | "pages";

// Error pages and other outputs Next.js adds on its own. No one visits them
// as routes, so they do not belong in the lockfile. Each router has its own:
// `/404` is the error page of the Pages Router, and in the `app` folder it is
// a route like any other.
const INTERNAL_ROUTES: Readonly<Record<Router, ReadonlySet<string>>> = {
  app: new Set(["/_global-error", "/_not-found"]),
  pages: new Set(["/404", "/500", "/_error"]),
};
const ROUTERS: readonly Router[] = ["app", "pages"];
const RSC_SUFFIX = ".rsc";
const DATA_ROUTE_MARKER = "/_next/data/";
// The payloads of the segments of a page are in a folder named after the
// page. On Windows Next.js writes their names with backslashes.
const SEGMENT_PAYLOAD = /\.segments[/\\]/u;
const DYNAMIC_SEGMENT_START = "[";
// The part of a segment that stands for a value: `[id]`, `[...parts]` or
// `[[...parts]]`.
const DYNAMIC_PART = /\[[^\]]*\]+/gu;
const PLACEHOLDER = "-";
const SEPARATOR = "/";
const INDEX = "/index";
const ROOT = "/";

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
 * Makes the test that tells a route from the other entries Next.js lists for
 * it. A page is listed several times: once as itself, and again for each
 * payload the client router fetches (`.rsc`, the payloads of its segments,
 * and `/_next/data/<build id>/*.json`). Only the first is a route.
 *
 * A name that ends in `.rsc` is a payload only when the page it belongs to is
 * listed too, because a route handler may have such a name itself. The
 * payload of the home page is `/index.rsc`, and that of a page at `/index` is
 * `/index/index.rsc`.
 * @param names - Every name the build lists, without the `basePath`.
 * @returns The test, which takes the name of an output.
 */
const routeTestOf = (names: readonly string[]): ((name: string) => boolean) => {
  const listed = new Set(names);
  return (name) => {
    if (name.includes(DATA_ROUTE_MARKER) || SEGMENT_PAYLOAD.test(name)) {
      return false;
    }
    if (!name.endsWith(RSC_SUFFIX)) {
      return true;
    }
    const page = name.slice(0, -RSC_SUFFIX.length);
    return !listed.has(page) && !listed.has(withoutPrefix(page, INDEX) ?? page);
  };
};

/**
 * Tells a route that people visit from one that Next.js adds on its own.
 * @param route - The route.
 * @param router - The router whose function serves the route. A route
 *   without a function is a file, and the internal names of both routers are
 *   left out of those.
 * @returns Whether the route belongs in a lockfile.
 */
const isPublicRoute = (route: string, router: Router | undefined): boolean => {
  const routers = router === undefined ? ROUTERS : [router];
  return !routers.some((each) => INTERNAL_ROUTES[each].has(route));
};

/**
 * Tells whether a route stands for many paths, as `/blog/[slug]` does.
 * @param route - The route.
 * @returns Whether the route has a dynamic segment.
 */
const hasDynamicSegment = (route: string): boolean =>
  route.includes(DYNAMIC_SEGMENT_START);

/**
 * Makes the test that tells a path of a route from the entries Next.js lists
 * for the route itself. A path has a value for every dynamic segment:
 * `/blog/a` for `/blog/[slug]`. The other entries still hold a segment as the
 * route writes it: the route's own entry, the same with a locale in front,
 * and a shell that knows only some of the values, such as `/en/news/[slug]`
 * for `/[lang]/news/[slug]`.
 * @param route - A route with dynamic segments.
 * @returns The test, which takes the id of a prerender of that route.
 */
const pathTestOf = (route: string): ((id: string) => boolean) => {
  const open = route
    .split(SEPARATOR)
    .filter((segment) => hasDynamicSegment(segment));
  return (id) => {
    const segments = new Set(id.split(SEPARATOR));
    return !open.some((segment) => segments.has(segment));
  };
};

/**
 * Gives the name under which Next.js prerenders a metadata file that lies in
 * a dynamic segment. Every value is a dash there: `/shop/[id]/icon.png` is
 * prerendered as `/shop/-/icon.png`.
 * @param route - A route.
 * @returns The route with a dash for each dynamic segment.
 */
const withPlaceholders = (route: string): string =>
  route.replaceAll(DYNAMIC_PART, PLACEHOLDER);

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

export {
  hasDynamicSegment,
  isPublicRoute,
  pathTestOf,
  routeTestOf,
  withPlaceholders,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
};
export type { Router };
