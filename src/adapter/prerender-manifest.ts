import type { RevalidateTimes } from "../core/build-result.js";
import { isRecord } from "../shared/guards.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

// Next.js writes this file into the build directory before it calls an
// adapter, in every supported version.
const MANIFEST_FILE = "prerender-manifest.json";

/** What the prerender manifest of a build says. */
interface Prerendered {
  /** Every path rendered at build time. */
  readonly paths: readonly string[];
  /** The seconds between revalidations, by path. */
  readonly revalidateTimes: RevalidateTimes;
}

const NOTHING_PRERENDERED: Prerendered = { paths: [], revalidateTimes: {} };

// The manifest holds a number of seconds for a route that revalidates and
// `false` for one that never does.
const secondsOf = (entry: unknown): number | undefined => {
  const seconds = isRecord(entry)
    ? entry["initialRevalidateSeconds"]
    : undefined;
  return typeof seconds === "number" ? seconds : undefined;
};

const timeOf = ([route, entry]: readonly [
  string,
  unknown,
]): readonly (readonly [string, number])[] => {
  const seconds = secondsOf(entry);
  return seconds === undefined ? [] : [[route, seconds]];
};

/**
 * Picks the rendered paths and their revalidation times out of a prerender
 * manifest. The manifest is written by Next.js, not by this package, so
 * nothing in it is taken for granted: whatever does not look as expected is
 * left out. Its `routes` hold the paths; the shells of routes with dynamic
 * segments are elsewhere in it.
 * @param manifest - The parsed `prerender-manifest.json` of a build.
 * @returns The paths, and the seconds between revalidations by path.
 */
const prerenderedOf = (manifest: unknown): Prerendered => {
  const routes = isRecord(manifest) ? manifest["routes"] : undefined;
  if (!isRecord(routes)) {
    return NOTHING_PRERENDERED;
  }
  const times = Object.entries(routes).flatMap(
    (entry: readonly [string, unknown]) => timeOf(entry),
  );
  return {
    paths: Object.keys(routes),
    revalidateTimes: Object.fromEntries(times),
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
