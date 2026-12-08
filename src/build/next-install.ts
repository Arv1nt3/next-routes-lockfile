import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { isRecord } from "../shared/guards.js";
import path from "node:path";

/** The Next.js that an app builds with. */
interface NextInstall {
  /** The script that the `next` command runs. */
  readonly bin: string;
  readonly version: string;
}

// The Adapter API, which reports how routes render, is stable since 16.2.
const MINIMUM_MAJOR = 16;
const MINIMUM_MINOR = 2;

/** The oldest Next.js that next-routes-lockfile works with. */
const MINIMUM_NEXT_VERSION = "16.2.0";

const versionOf = (manifest: unknown): string | undefined =>
  isRecord(manifest) && typeof manifest["version"] === "string"
    ? manifest["version"]
    : undefined;

// Next.js is looked up the way the app itself would find it, so a copy that a
// monorepo hoists to its root is found too.
const readInstall = async (
  projectDir: string,
): Promise<NextInstall | undefined> => {
  const fromProject = createRequire(path.join(projectDir, "package.json"));
  const manifestFile = fromProject.resolve("next/package.json");
  const manifest: unknown = JSON.parse(await fs.readFile(manifestFile, "utf8"));
  const version = versionOf(manifest);
  return version === undefined
    ? undefined
    : {
        bin: path.join(path.dirname(manifestFile), "dist", "bin", "next"),
        version,
      };
};

/**
 * Finds the Next.js that an app builds with.
 * @param projectDir - Absolute path of the app.
 * @returns The install, or undefined when the app has no usable Next.js.
 */
const locateNext = async (
  projectDir: string,
): Promise<NextInstall | undefined> => {
  try {
    return await readInstall(projectDir);
  } catch {
    return undefined;
  }
};

/**
 * Tells whether a Next.js version reports how its routes render.
 * @param version - A version such as `16.2.0` or `16.3.0-canary.4`.
 * @returns Whether next-routes-lockfile works with that version.
 */
const supportsAdapters = (version: string): boolean => {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  return (
    major > MINIMUM_MAJOR || (major === MINIMUM_MAJOR && minor >= MINIMUM_MINOR)
  );
};

export { MINIMUM_NEXT_VERSION, locateNext, supportsAdapters };
export type { NextInstall };
