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
const DATA_ROUTES = "/_next/data/";
// The payloads of the segments of a page are in a folder named after the
// page, and each name ends in `.segment.rsc`. On Windows Next.js writes
// their names with backslashes. A folder name can hold a line or paragraph
// separator, so `.` takes those too.
const SEGMENT_PAYLOAD = /\.segments[/\\].*\.segment\.rsc$/su;
// A segment that stands for a value is a whole segment in brackets: `[id]`,
// `[...parts]` or `[[...parts]]`. A bracket inside a segment, as in
// `report[old]copy`, is part of its name, and Next.js reads it so too.
const DYNAMIC_SEGMENT = /^\[[^/]+\]$/u;
// An intercepting route writes a marker in front of the segment it
// intercepts: `(.)[id]`, `(..)[id]`, `(..)(..)[id]` or `(...)[id]`. Next.js
// takes the marker off before it asks whether a segment stands for a value.
const INTERCEPTION_MARKER = /^(?:\(\.\.\)\(\.\.\)|\(\.{1,3}\))/u;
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

/** Tells a route from the payloads listed beside it, for each router. */
interface RouteTests {
  readonly app: (name: string, parent?: string) => boolean;
  readonly pages: (name: string) => boolean;
}

const isPagesRouterRoute = (name: string): boolean =>
  !name.startsWith(DATA_ROUTES);

/**
 * Makes the tests that tell a route from the other entries Next.js lists for
 * it. A page is listed several times: once as itself, and again for each
 * payload the client router fetches. Only the first is a route.
 *
 * The Pages Router fetches `/_next/data/<build id>/*.json`, and nothing else
 * it lists is a payload: a page may well be named `/guide.rsc` or
 * `/books.segments/chapter`. The App Router fetches `.rsc` and the payloads
 * of the segments of a page. A folder whose name starts with `_` is not part
 * of a route, so a route of the App Router starts with `/_next` only when its
 * folder writes the underscore as `%5F`, and the manifests then list it.
 *
 * A route of the App Router may be named like a payload too, as
 * `app/guide.rsc` is. Its declaration names the route itself. It says
 * nothing about a payload with that name listed under a different parent.
 * Otherwise a name that ends in `.rsc` is a payload only when
 * the page it belongs to is listed too. The payload of the home page is
 * `/index.rsc`, and that of a page at `/index` is `/index/index.rsc`.
 * @param names - Every name the build lists, without the `basePath`.
 * @param isNamedRoute - Tells a name declared by the App Router manifest.
 * @returns The test of each router, which takes the name of an output and,
 *   for an App Router prerender, the id of the function that rendered it.
 */
const routeTestsOf = (
  names: readonly string[],
  isNamedRoute: (name: string) => boolean,
): RouteTests => {
  const listed = new Set(names);
  const app = (name: string, parent: string = name): boolean => {
    if (name === parent && isNamedRoute(name)) {
      return true;
    }
    if (!isPagesRouterRoute(name) || SEGMENT_PAYLOAD.test(name)) {
      return false;
    }
    if (!name.endsWith(RSC_SUFFIX)) {
      return true;
    }
    const page = name.slice(0, -RSC_SUFFIX.length);
    return !listed.has(page) && !listed.has(withoutPrefix(page, INDEX) ?? page);
  };
  return { app, pages: isPagesRouterRoute };
};

/**
 * Tells a route that people visit from one that Next.js adds on its own.
 * @param route - The route.
 * @param router - The router whose function or file serves the route. For a
 *   route that has neither, the internal names of both routers are left out.
 * @returns Whether the route belongs in a lockfile.
 */
const isPublicRoute = (route: string, router: Router | undefined): boolean => {
  const routers = router === undefined ? ROUTERS : [router];
  return !routers.some((each) => INTERNAL_ROUTES[each].has(route));
};

const isDynamicSegment = (segment: string): boolean =>
  DYNAMIC_SEGMENT.test(segment.replace(INTERCEPTION_MARKER, ""));

/**
 * Tells whether a route stands for many paths, as `/blog/[slug]` does.
 * @param route - The route.
 * @returns Whether the route has a dynamic segment.
 */
const hasDynamicSegment = (route: string): boolean =>
  route.split(SEPARATOR).some((segment) => isDynamicSegment(segment));

/**
 * Makes the test that tells a path of a route from the entries Next.js lists
 * for the route itself. A path has a value for every dynamic segment:
 * `/blog/a` for `/blog/[slug]`. The other entries still hold a segment as the
 * route writes it: the route's own entry, the same with a locale in front,
 * and a shell that knows only some of the values, such as `/en/news/[slug]`
 * for `/[lang]/news/[slug]`. A value may look like a segment of the route,
 * as `[group]` does in `/catalog/first/[group]` for `/catalog/[group]/[id]`,
 * so a path that the prerender manifest lists is a path whatever it holds.
 * @param route - A route with dynamic segments.
 * @param isRendered - Tells a path that the prerender manifest lists.
 * @returns The test, which takes the id of a prerender of that route.
 */
const pathTestOf = (
  route: string,
  isRendered: (id: string) => boolean,
): ((id: string) => boolean) => {
  const open = route
    .split(SEPARATOR)
    .filter((segment) => isDynamicSegment(segment));
  return (id) => {
    if (isRendered(id)) {
      return true;
    }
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
  route
    .split(SEPARATOR)
    .map((segment) => (DYNAMIC_SEGMENT.test(segment) ? PLACEHOLDER : segment))
    .join(SEPARATOR);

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
  routeTestsOf,
  withPlaceholders,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
};
export type { RouteTests, Router };
