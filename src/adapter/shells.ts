import type { PrerenderOutput } from "../core/build-result.js";
import { isEmptyFile } from "../shared/build-identity.js";
import path from "node:path";

// A prerendered file together with the prerender it belongs to.
interface Shell {
  readonly file: string;
  readonly id: string;
}

interface ShellState extends Shell {
  readonly empty: boolean;
}

// Only a prerender that leaves part of the page to the request has a shell.
// Any other prerender is the whole response, and an empty one is a response
// without a body.
const shellOf = (prerender: PrerenderOutput): readonly Shell[] => {
  const { fallback, id } = prerender;
  return typeof fallback?.postponedState === "string" &&
    fallback.filePath !== undefined
    ? [{ file: path.resolve(fallback.filePath), id }]
    : [];
};

/**
 * Checks which prerenders have empty shells and retains the exact files
 * observed so a later build with the same ID cannot change that answer.
 *
 * With Cache Components a route may leave its whole page to the request: one
 * without a `Suspense` boundary below the `<html>` element, or one that opts
 * out of its static shell. Next.js still reports a prerender for it, with a
 * shell that is an empty file. Its own route table lists such a route as
 * rendered on request, except a route with dynamic segments, which it still
 * marks as partly prerendered. Newer versions say in the output that the
 * shell is empty; the file says it in every supported version.
 * @param prerenders - The prerenders of a build.
 * @returns The file and emptiness of each shell.
 */
const readShells = async (
  prerenders: readonly PrerenderOutput[],
): Promise<readonly ShellState[]> => {
  const shells = prerenders.flatMap((prerender) => shellOf(prerender));
  const states = await Promise.all(
    shells.map(async ({ file, id }) => ({
      empty: await isEmptyFile(file),
      file,
      id,
    })),
  );
  return states;
};

export { readShells };
export type { ShellState };
