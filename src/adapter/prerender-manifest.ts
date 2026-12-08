import type { RevalidateTimes } from "../core/build-result.js";
import { isRecord } from "../shared/guards.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

// Next.js writes this file into the build directory before it calls an
// adapter, in every supported version.
const MANIFEST_FILE = "prerender-manifest.json";
const NO_TIMES: RevalidateTimes = {};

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
 * Picks the revalidation times out of a prerender manifest. The manifest is
 * written by Next.js, not by this package, so nothing in it is taken for
 * granted: whatever does not look as expected is left out.
 * @param manifest - The parsed `prerender-manifest.json` of a build.
 * @returns The seconds between revalidations, by route.
 */
const revalidateTimesOf = (manifest: unknown): RevalidateTimes => {
  const routes = isRecord(manifest) ? manifest["routes"] : undefined;
  if (!isRecord(routes)) {
    return NO_TIMES;
  }
  const times = Object.entries(routes).flatMap(
    (entry: readonly [string, unknown]) => timeOf(entry),
  );
  return Object.fromEntries(times);
};

/**
 * Reads how often the prerendered routes of a build revalidate.
 *
 * The outputs an adapter receives carry this for pages and route handlers,
 * but not for a metadata file such as `/sitemap.xml`: Next.js hands that over
 * as a plain file. The prerender manifest of the build still has it.
 * @param distDir - Absolute path of the build directory.
 * @returns The seconds between revalidations, by route. Empty for a build
 * without the manifest.
 */
const readRevalidateTimes = async (
  distDir: string,
): Promise<RevalidateTimes> => {
  const text = await readTextIfPresent(path.join(distDir, MANIFEST_FILE));
  if (text === undefined) {
    return NO_TIMES;
  }
  const manifest: unknown = JSON.parse(text);
  return revalidateTimesOf(manifest);
};

export { readRevalidateTimes, revalidateTimesOf };
