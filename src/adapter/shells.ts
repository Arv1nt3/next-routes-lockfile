import type { PrerenderOutput } from "../core/build-result.js";
import fs from "node:fs/promises";

// A prerendered file together with the prerender it belongs to.
interface Shell {
  readonly file: string;
  readonly id: string;
}

const EMPTY = 0;

// Only a prerender that leaves part of the page to the request has a shell.
// Any other prerender is the whole response, and an empty one is a response
// without a body.
const shellOf = (prerender: PrerenderOutput): readonly Shell[] => {
  const { fallback, id } = prerender;
  return typeof fallback?.postponedState === "string" &&
    fallback.filePath !== undefined
    ? [{ file: fallback.filePath, id }]
    : [];
};

// Next.js writes every shell before it calls the adapter. One that cannot be
// looked at leaves the mode of its route unknown, `dynamic` or `ppr`, so the
// error ends the recording rather than a guess going into the lockfile.
const isEmptyFile = async (file: string): Promise<boolean> => {
  const stats = await fs.stat(file);
  return stats.size === EMPTY;
};

/**
 * Finds the prerenders that prerendered nothing.
 *
 * With Cache Components a route may leave its whole page to the request: one
 * without a `Suspense` boundary below the `<html>` element, or one that opts
 * out of its static shell. Next.js still reports a prerender for it, with a
 * shell that is an empty file. Its own route table lists such a route as
 * rendered on request, except a route with dynamic segments, which it still
 * marks as partly prerendered. Newer versions say in the output that the
 * shell is empty; the file says it in every supported version.
 * @param prerenders - The prerenders of a build.
 * @returns The ids of those whose shell is empty.
 */
const findEmptyShells = async (
  prerenders: readonly PrerenderOutput[],
): Promise<readonly string[]> => {
  const shells = prerenders.flatMap((prerender) => shellOf(prerender));
  const empty = await Promise.all(
    shells.map(async ({ file, id }) => ((await isEmptyFile(file)) ? [id] : [])),
  );
  return empty.flat();
};

export { findEmptyShells };
