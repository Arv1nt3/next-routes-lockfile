import type { PathOwners, RevalidateTimes } from "../core/build-result.js";
import { isMapping, isRecord, isRouteName } from "../shared/guards.js";
import { CHECK_AGAIN } from "../shared/check-command.js";
import type { Manifests } from "../shared/build-identity.js";

/** What the prerender manifest of a build says. */
interface Prerendered {
  /** The payloads that the client router fetches for the rendered paths. */
  readonly dataRoutes: readonly string[];
  /** Source routes by path. A null or invalid source has no entry. */
  readonly owners: PathOwners;
  /** Every path rendered at build time. */
  readonly paths: readonly string[];
  /** The seconds between revalidations, by path. */
  readonly revalidateTimes: RevalidateTimes;
}

const NOTHING_PRERENDERED: Prerendered = {
  dataRoutes: [],
  owners: {},
  paths: [],
  revalidateTimes: {},
};

// Only a complete, valid entry can prove that a path was rendered.
interface Fields {
  readonly dataRoute: string | null;
  readonly initialRevalidateSeconds: number | false;
  readonly srcRoute: string | null;
}

// One entry of the `routes` of the manifest: a path and what is said of it.
type Entry = readonly [string, Fields];

const isTimeOrNever = (value: unknown): boolean =>
  value === false ||
  (typeof value === "number" && value >= 0 && value < Number.POSITIVE_INFINITY);

const isRouteOrNothing = (value: unknown): boolean =>
  value === null || isRouteName(value);

// What every release of Next.js since 16.2.0 writes for each path, as seen
// in the manifests of builds with every one of them: how often the path
// revalidates, or `false`, and the route and the payload it belongs to, or
// `null`. An entry without them was not written by Next.js, and says
// nothing of a path.
const isPathEntry = (entry: unknown): entry is Fields =>
  isMapping(entry) &&
  isTimeOrNever(entry["initialRevalidateSeconds"]) &&
  isRouteOrNothing(entry["srcRoute"]) &&
  isRouteOrNothing(entry["dataRoute"]);

// The entry of a path, or none for a name that is no path or for an entry of
// another shape.
const pathEntryOf = ([name, entry]: readonly [string, unknown]): Entry[] =>
  isRouteName(name) && isPathEntry(entry) ? [[name, entry]] : [];

const nameOf = ([name]: Entry): string => name;

const timeOf = ([route, entry]: Entry): readonly (readonly [
  string,
  number,
])[] => {
  const seconds = entry.initialRevalidateSeconds;
  return seconds === false ? [] : [[route, seconds]];
};

// The route a path was rendered for: the route itself, or the route with
// dynamic segments whose value it is.
const ownerOf = ([route, entry]: Entry): readonly (readonly [
  string,
  string,
])[] => {
  const owner = entry.srcRoute;
  return owner === null ? [] : [[route, owner]];
};

const dataRouteOf = ([, entry]: Entry): readonly string[] =>
  entry.dataRoute === null ? [] : [entry.dataRoute];

// A metadata file without a usable entry looks static even when it
// revalidates. Never let a partial reading prove a lockfile matches.
const malformedManifest = (problem: string): never => {
  throw new SyntaxError(
    `The build produced a malformed prerender-manifest.json. ${problem} Route modes and revalidation times cannot be verified. Check that no build step rewrites this file. ${CHECK_AGAIN}`,
  );
};

const parseManifest = (text: string): unknown => {
  try {
    const manifest: unknown = JSON.parse(text);
    return manifest;
  } catch {
    return malformedManifest("The file is not valid JSON.");
  }
};

/**
 * Picks the rendered paths out of a prerender manifest, with their
 * revalidation times, source routes and payloads where available. The
 * manifest is written by Next.js, not by this package, so nothing in it is
 * taken for granted: whatever does not look as expected is left out, such as
 * a list where a mapping of paths belongs, a name that is not a path, or an
 * entry without the fields that Next.js writes for every path. Its
 * `routes` hold the paths; the shells of routes with dynamic segments are
 * elsewhere in it.
 * @param manifest - The parsed `prerender-manifest.json` of a build.
 * @param onInvalid - Called when the routes mapping or a path is invalid.
 *   Recording rejects the build. Inspection can still examine intact paths.
 * @returns What the manifest says of the paths rendered at build time.
 */
const prerenderedOf = (
  manifest: unknown,
  onInvalid?: (problem: string) => void,
): Prerendered => {
  const routes = isRecord(manifest) ? manifest["routes"] : undefined;
  if (!isMapping(routes)) {
    onInvalid?.("Expected an object named routes.");
    return NOTHING_PRERENDERED;
  }
  const paths = Object.entries(routes);
  const entries = paths.flatMap((entry: readonly [string, unknown]) =>
    pathEntryOf(entry),
  );
  if (entries.length !== paths.length) {
    onInvalid?.(
      "Expected a valid path, srcRoute, dataRoute and initialRevalidateSeconds for every entry in routes.",
    );
  }
  return {
    dataRoutes: entries.flatMap((entry: Entry) => dataRouteOf(entry)),
    owners: Object.fromEntries(
      entries.flatMap((entry: Entry) => ownerOf(entry)),
    ),
    paths: entries.map((entry: Entry) => nameOf(entry)),
    revalidateTimes: Object.fromEntries(
      entries.flatMap((entry: Entry) => timeOf(entry)),
    ),
  };
};

/**
 * Reads which paths of a build were rendered at build time, and how often
 * they revalidate.
 *
 * The outputs an adapter receives list a rendered path beside the payloads
 * and shells of its route, and a value can make a path look like either. The
 * outputs also carry how often pages and route handlers revalidate, but not a
 * metadata file such as `/sitemap.xml`: Next.js hands that over as a plain
 * file. The prerender manifest of the build has both.
 * @param manifests - The files captured for this build.
 * @returns The paths and their revalidation times. Empty for a build without
 * the manifest.
 * @throws {SyntaxError} If the manifest is present and cannot be read in full.
 */
const readPrerendered = (manifests: Manifests): Prerendered => {
  const text = manifests.prerender;
  if (text === undefined) {
    return NOTHING_PRERENDERED;
  }
  return prerenderedOf(parseManifest(text), malformedManifest);
};

export { prerenderedOf, readPrerendered };
