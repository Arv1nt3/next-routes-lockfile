import type { PathOwners, RevalidateTimes } from "../core/build-result.js";
import { isMapping, isRecord, isRouteName } from "../shared/guards.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

// Next.js writes this file into the build directory before it calls an
// adapter, in every supported version.
const MANIFEST_FILE = "prerender-manifest.json";

/** What the prerender manifest of a build says. */
interface Prerendered {
  /** The payloads that the client router fetches for the rendered paths. */
  readonly dataRoutes: readonly string[];
  /** The route each rendered path belongs to, by path. */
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

/** What Next.js says of one path, as a mapping of fields. */
type Fields = Readonly<Record<string, unknown>>;

// The manifest holds a number of seconds for a route that revalidates and
// `false` for one that never does. A time below zero, or one so large that it
// reads as infinity, is no time that a lockfile can hold.
const secondsOf = (entry: Fields): number | undefined => {
  const seconds = entry["initialRevalidateSeconds"];
  const isTime =
    typeof seconds === "number" &&
    seconds >= 0 &&
    seconds < Number.POSITIVE_INFINITY;
  return isTime ? seconds : undefined;
};

// One entry of the `routes` of the manifest: a path and what is said of it.
type Entry = readonly [string, Fields];

const isTimeOrNever = (value: unknown): boolean =>
  typeof value === "number" || value === false;

const isTextOrNothing = (value: unknown): boolean =>
  typeof value === "string" || value === null;

// What every release of Next.js since 16.2.0 writes for each path, as seen
// in the manifests of builds with every one of them: how often the path
// revalidates, or `false`, and the route and the payload it belongs to, or
// `null`. An entry without them was not written by Next.js, and says
// nothing of a path.
const isPathEntry = (entry: unknown): entry is Fields =>
  isMapping(entry) &&
  isTimeOrNever(entry["initialRevalidateSeconds"]) &&
  isTextOrNothing(entry["srcRoute"]) &&
  isTextOrNothing(entry["dataRoute"]);

// The entry of a path, or none for a name that is no path or for an entry of
// another shape.
const pathEntryOf = ([name, entry]: readonly [string, unknown]): Entry[] =>
  isRouteName(name) && isPathEntry(entry) ? [[name, entry]] : [];

const nameOf = ([name]: Entry): string => name;

const timeOf = ([route, entry]: Entry): readonly (readonly [
  string,
  number,
])[] => {
  const seconds = secondsOf(entry);
  return seconds === undefined ? [] : [[route, seconds]];
};

// A field of an entry that names a route or a path, if it does.
const routeFieldOf = (entry: Fields, field: string): string | undefined => {
  const value = entry[field];
  return isRouteName(value) ? value : undefined;
};

// The route a path was rendered for: the route itself, or the route with
// dynamic segments whose value it is.
const ownerOf = ([route, entry]: Entry): readonly (readonly [
  string,
  string,
])[] => {
  const owner = routeFieldOf(entry, "srcRoute");
  return owner === undefined ? [] : [[route, owner]];
};

const dataRouteOf = ([, entry]: Entry): readonly string[] => {
  const dataRoute = routeFieldOf(entry, "dataRoute");
  return dataRoute === undefined ? [] : [dataRoute];
};

/**
 * Picks the rendered paths out of a prerender manifest, with their
 * revalidation times, the route each belongs to and the payloads of each. The
 * manifest is written by Next.js, not by this package, so nothing in it is
 * taken for granted: whatever does not look as expected is left out, such as
 * a list where a mapping of paths belongs, a name that is not a path, or an
 * entry without the fields that Next.js writes for every path. Its
 * `routes` hold the paths; the shells of routes with dynamic segments are
 * elsewhere in it.
 * @param manifest - The parsed `prerender-manifest.json` of a build.
 * @returns What the manifest says of the paths rendered at build time.
 */
const prerenderedOf = (manifest: unknown): Prerendered => {
  const routes = isRecord(manifest) ? manifest["routes"] : undefined;
  if (!isMapping(routes)) {
    return NOTHING_PRERENDERED;
  }
  const entries = Object.entries(routes).flatMap(
    (entry: readonly [string, unknown]) => pathEntryOf(entry),
  );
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
 * @param distDir - Absolute path of the build directory.
 * @returns The paths and their revalidation times. Empty for a build without
 * the manifest.
 */
const readPrerendered = async (distDir: string): Promise<Prerendered> => {
  const text = await readTextIfPresent(path.join(distDir, MANIFEST_FILE));
  if (text === undefined) {
    return NOTHING_PRERENDERED;
  }
  const manifest: unknown = JSON.parse(text);
  return prerenderedOf(manifest);
};

export { prerenderedOf, readPrerendered };
