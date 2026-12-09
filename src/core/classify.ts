import type { BuildResult, PrerenderOutput } from "./build-result.js";
import type { Revalidate, Route, RouteMode } from "./lockfile.js";
import { hasDynamicSegment, isPublicRoute, pathTestOf } from "./route-names.js";
import { largestOf, smallestOf } from "../shared/numbers.js";
import type { Router } from "./route-names.js";
import { listingOf } from "./listing.js";

// What classification knows about one route.
interface Evidence {
  /**
   * The entries that are a path: all of them for a route that is one path,
   * and those rendered at build time for a route with dynamic segments.
   */
  readonly paths: readonly PrerenderOutput[];
  readonly prerenders: readonly PrerenderOutput[];
  readonly route: string;
  /** The router whose function serves the route; none for a plain file. */
  readonly router: Router | undefined;
}

const isPlainFile = (evidence: Evidence): boolean =>
  evidence.prerenders.length === 0 && evidence.router === undefined;

// The entries that say how a route renders. For a route that is one path,
// that is every entry.
//
// A route with dynamic segments also has entries for itself, which say what
// is served for a path that was not rendered at build time: the shell of a
// partially prerendered route, or the fallback page of the Pages Router. How
// the route renders is read from its paths, so that a path that turns from
// fully static to partially prerendered shows, whatever the shell does. Only
// a route without any path is read from its shells. The fallback page never
// counts: Next.js reports it as revalidating every second, whatever the
// route does.
const decisiveOf = (evidence: Evidence): readonly PrerenderOutput[] => {
  const readsPaths = evidence.paths.length > 0 || evidence.router === "pages";
  return readsPaths ? evidence.paths : evidence.prerenders;
};

// A prerender says how often it revalidates. Two things do not, and for them
// the prerender manifest is asked. A metadata file of the App Router, such as
// `/sitemap.xml`, is handed to an adapter as a plain file even when it is
// rendered again from time to time. And a page of the Pages Router that was
// not found at build time has nothing to serve, when the app has no static
// 404 page to serve in its place.
const intervalsOf = (
  evidence: Evidence,
  build: BuildResult,
): readonly (number | false | undefined)[] =>
  isPlainFile(evidence)
    ? [build.revalidateTimes[evidence.route]]
    : decisiveOf(evidence).map(
        (prerender) =>
          prerender.fallback?.initialRevalidate ??
          build.revalidateTimes[prerender.id],
      );

const revalidateOf = (
  evidence: Evidence,
  build: BuildResult,
): Revalidate | undefined => {
  const seconds = intervalsOf(evidence, build).filter(
    (value) => typeof value === "number",
  );
  const [first] = seconds;
  return first === undefined
    ? undefined
    : { max: largestOf(seconds, first), min: smallestOf(seconds, first) };
};

// With Cache Components every prerender is marked partially static, so the
// only reliable sign of Partial Prerendering is a postponed state: the part
// of the page that waits for the request.
const isPartiallyPrerendered = (evidence: Evidence): boolean =>
  decisiveOf(evidence).some(
    (prerender) => typeof prerender.fallback?.postponedState === "string",
  );

const modeOf = (
  evidence: Evidence,
  revalidate: Revalidate | undefined,
): RouteMode => {
  if (evidence.prerenders.length === 0 && evidence.router !== undefined) {
    return "dynamic";
  }
  if (isPartiallyPrerendered(evidence)) {
    return "ppr";
  }
  return revalidate === undefined ? "static" : "isr";
};

// A path is counted once, also when Next.js lists two entries under its name:
// with the values `one` and `one.rsc`, the payload of `/chapters/one` and the
// path `/chapters/one.rsc` have the same name.
const countPaths = (evidence: Evidence): number | undefined =>
  evidence.prerenders.length > 0 && hasDynamicSegment(evidence.route)
    ? new Set(evidence.paths.map(({ id }) => id)).size
    : undefined;

const classify = (evidence: Evidence, build: BuildResult): Route => {
  const revalidate = revalidateOf(evidence, build);
  return {
    mode: modeOf(evidence, revalidate),
    paths: countPaths(evidence),
    revalidate,
    route: evidence.route,
  };
};

// What a build lists for one route.
type Listed = Pick<Evidence, "prerenders" | "router">;

const evidenceOf = (
  route: string,
  { prerenders, router }: Listed,
  isRendered: (id: string) => boolean,
): Evidence => {
  const isPath = pathTestOf(route, isRendered);
  return {
    paths: prerenders.filter((prerender) => isPath(prerender.id)),
    prerenders,
    route,
    router,
  };
};

/**
 * Works out how every route of a build renders.
 *
 * Reads only what Next.js has reported since 16.2.0, so a route that Next.js
 * renders the same way gets the same line on every supported version.
 * @param build - The outputs of one build.
 * @returns One entry per route, sorted by route.
 */
const classifyRoutes = (build: BuildResult): readonly Route[] => {
  const { files, prerenders, routers } = listingOf(build);
  const routes = new Set([
    ...routers.keys(),
    ...prerenders.keys(),
    ...files.keys(),
  ]);
  const rendered = new Set(build.renderedPaths);
  return [...routes]
    .filter((route) =>
      isPublicRoute(route, routers.get(route) ?? files.get(route)),
    )
    .toSorted()
    .map((route) =>
      classify(
        evidenceOf(
          route,
          {
            prerenders: prerenders.get(route) ?? [],
            router: routers.get(route),
          },
          (id) => rendered.has(id),
        ),
        build,
      ),
    );
};

export { classifyRoutes };
