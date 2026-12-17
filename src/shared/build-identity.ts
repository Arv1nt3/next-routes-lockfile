import { isList, isRecord } from "./guards.js";
import { readUtf8IfPresent, writeFileAtomically } from "./files.js";
import fs from "node:fs/promises";
import { hash } from "node:crypto";
import path from "node:path";

// A project can reuse a build ID. Compare the files describing the routes
// too, including the difference between an absent and an empty manifest.
const MANIFESTS = [
  "prerender-manifest.json",
  "routes-manifest.json",
  "app-path-routes-manifest.json",
  "server/pages-manifest.json",
  "server/middleware-manifest.json",
  "server/app-paths-manifest.json",
];

interface Shell {
  readonly empty: boolean;
  readonly file: string;
}

/**
 * Checks the prerendered shell as it existed when the adapter ran.
 * @param file - The shell supplied by Next.js.
 * @returns Whether the regular file has no content.
 */
const isEmptyFile = async (file: string): Promise<boolean> => {
  const stats = await fs.stat(file);
  if (!stats.isFile()) {
    throw new Error(
      `Expected a regular file for the prerendered shell at ${file}.`,
    );
  }
  return stats.size === 0;
};

/** The same manifest contents feed classification and verification. */
interface Manifests {
  readonly app: string | undefined;
  readonly appPaths: string | undefined;
  readonly contents: readonly (string | undefined)[];
  readonly middleware: string | undefined;
  readonly prerender: string | undefined;
  readonly routes: string | undefined;
}

/**
 * Captures each manifest once so a concurrent rewrite cannot supply one
 * version to the classifier and another to the fingerprint.
 * @param distDir - Absolute build directory.
 * @returns The raw manifest contents and named classification inputs.
 */
const readManifests = async (distDir: string): Promise<Manifests> => {
  const reads: Promise<string | undefined>[] = [];
  for (const file of MANIFESTS) {
    reads.push(readUtf8IfPresent(path.join(distDir, file)));
  }
  const contents = await Promise.all(reads);
  const [prerender, routes, app, , middleware, appPaths] = contents;
  return { app, appPaths, contents, middleware, prerender, routes };
};

/**
 * Identifies route data on disk when Next.js has finished prerendering.
 * @param manifests - The exact manifest contents captured for this build.
 * @param shells - The files and emptiness observed by the classifier.
 * @returns A digest, or undefined if the prerender manifest is missing.
 */
const fingerprintOf = (
  manifests: Manifests,
  shells: readonly Shell[],
): string | undefined => {
  const states = shells.map(({ file, empty }) => [file, empty]);
  return manifests.prerender === undefined
    ? undefined
    : hash("sha256", JSON.stringify([...manifests.contents, ...states]));
};

/**
 * Computes a fingerprint of a build directory for comparison.
 * @param distDir - Absolute build directory.
 * @param shells - The shell checks for this build.
 * @returns A digest or undefined if the required manifest is missing.
 */
const buildFingerprint = async (
  distDir: string,
  shells: readonly Shell[] = [],
): Promise<string | undefined> =>
  fingerprintOf(await readManifests(distDir), shells);

/**
 * Checks the identity of a recorded build before accepting any of its routes.
 * @param note - The adapter's record for one build.
 * @returns Whether its ID and route manifests are still present and match.
 */
const matchesBuild = async (
  note: Readonly<Record<string, unknown>>,
): Promise<boolean> => {
  const { buildId, distDir, fingerprint, shells } = note;
  if (
    typeof buildId !== "string" ||
    buildId === "" ||
    typeof distDir !== "string" ||
    !path.isAbsolute(distDir) ||
    typeof fingerprint !== "string" ||
    !isList(shells) ||
    !shells.every(
      (file): file is string =>
        typeof file === "string" && path.isAbsolute(file),
    )
  ) {
    return false;
  }
  const current = await readUtf8IfPresent(path.join(distDir, "BUILD_ID"));
  try {
    const states = await Promise.all(
      shells.map(async (file) => ({ empty: await isEmptyFile(file), file })),
    );
    return (
      current === buildId &&
      (await buildFingerprint(distDir, states)) === fingerprint
    );
  } catch {
    // A finisher can replace, move or remove an input after recording.
    // The classification cannot be verified without the same observations.
    return false;
  }
};

/**
 * Replaces the complete outcome in one rename. Concurrent writers must never
 * leave the routes of one build beside the ID or status of another.
 * @param file - The adapter's snapshot file.
 * @param outcome - One build's routes and identity or its reason for refusal.
 * @returns A promise that settles when the file is replaced.
 */
const publish = async (
  file: string,
  outcome: Readonly<Record<string, unknown>>,
): Promise<void> => {
  const text = JSON.stringify(outcome);
  try {
    await writeFileAtomically(file, text);
  } catch (error) {
    // Concurrent renames onto the same file on Windows can leave one
    // writer with a sharing violation until the other rename completes.
    if (!isRecord(error) || error["code"] !== "EPERM") {
      throw error;
    }
    await writeFileAtomically(file, text);
  }
};

export {
  buildFingerprint,
  fingerprintOf,
  isEmptyFile,
  matchesBuild,
  publish,
  readManifests,
};
export type { Manifests };
