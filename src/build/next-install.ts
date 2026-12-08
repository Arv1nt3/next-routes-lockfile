import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { isRecord } from "../shared/guards.js";
import { messageOf } from "../shared/errors.js";
import path from "node:path";

/** The Next.js that an app builds with. */
interface NextInstall {
  /** The script that the `next` command runs. */
  readonly bin: string;
  readonly version: string;
}

// The numbers of a version, which semver compares part by part.
interface ReleaseNumber {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

interface Version extends ReleaseNumber {
  /** The part after `-`, such as `canary.3`; undefined for a release. */
  readonly prerelease: string | undefined;
}

// The Adapter API, which reports how routes render, is stable since 16.2.
const MINIMUM_RELEASE: ReleaseNumber = { major: 16, minor: 2, patch: 0 };

/** The oldest Next.js that next-routes-lockfile works with. */
const MINIMUM_NEXT_VERSION: string = [
  MINIMUM_RELEASE.major,
  MINIMUM_RELEASE.minor,
  MINIMUM_RELEASE.patch,
].join(".");

// The first release that builds, with an adapter attached, an app that has a
// metadata file in a folder below a dynamic segment.
const METADATA_FILES_RELEASE: ReleaseNumber = { major: 16, minor: 3, patch: 0 };

const METADATA_FILES_FAILURE =
  'Next.js before 16.3.0 has a failure of its own here. With an adapter attached, it cannot build a metadata file such as `icon.png` or `opengraph-image.png` in a folder below a dynamic segment, and it stops with "Invariant: failed to find source route". If that is what the build printed, upgrade Next.js to 16.3.0 or newer, for example with `npm install next@latest`.';

// A semver version. What follows a `+` names a build and does not count.
const VERSION =
  /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)(?:-(?<prerelease>[^+]+))?(?:\+.*)?$/u;

// What Node.js says when a package is not installed where it looks.
const MODULE_NOT_FOUND = "MODULE_NOT_FOUND";

const FULL_STOP_AT_END = /\.$/u;

const versionOf = (manifest: unknown): string | undefined =>
  isRecord(manifest) && typeof manifest["version"] === "string"
    ? manifest["version"]
    : undefined;

// Next.js is looked up the way the app itself would find it, so a copy that a
// monorepo hoists to its root is found too.
const readInstall = async (projectDir: string): Promise<NextInstall> => {
  const fromProject = createRequire(path.join(projectDir, "package.json"));
  const manifestFile = fromProject.resolve("next/package.json");
  const manifest: unknown = JSON.parse(await fs.readFile(manifestFile, "utf8"));
  const version = versionOf(manifest);
  if (version === undefined) {
    throw new Error(`${manifestFile} names no version`);
  }
  return {
    bin: path.join(path.dirname(manifestFile), "dist", "bin", "next"),
    version,
  };
};

/**
 * Finds the Next.js that an app builds with.
 *
 * Only a Next.js that cannot be found is missing. One that is there and
 * cannot be read is broken, and taking it for a missing one would send the
 * person to the wrong fix.
 * @param projectDir - Absolute path of the app.
 * @returns The install, or undefined when the app has no Next.js.
 * @throws {Error} When its Next.js cannot be read, such as a package file
 *   that is not JSON or names no version. The message says why.
 */
const locateNext = async (
  projectDir: string,
): Promise<NextInstall | undefined> => {
  try {
    return await readInstall(projectDir);
  } catch (error) {
    if (isRecord(error) && error["code"] === MODULE_NOT_FOUND) {
      return undefined;
    }
    const reason = messageOf(error).replace(FULL_STOP_AT_END, "");
    throw new Error(
      `Cannot read the Next.js that ${projectDir} uses: ${reason}.`,
      { cause: error },
    );
  }
};

const versionPartsOf = (version: string): Version | undefined => {
  const parts = VERSION.exec(version)?.groups;
  return parts === undefined
    ? undefined
    : {
        major: Number(parts["major"]),
        minor: Number(parts["minor"]),
        patch: Number(parts["patch"]),
        prerelease: parts["prerelease"],
      };
};

// The first number that differs decides. A prerelease comes before the
// release of its numbers, which it leads up to.
const isAtLeast = (version: Version, minimum: ReleaseNumber): boolean => {
  const difference = [
    version.major - minimum.major,
    version.minor - minimum.minor,
    version.patch - minimum.patch,
  ].find((part) => part !== 0);
  return difference === undefined
    ? version.prerelease === undefined
    : difference > 0;
};

const reaches = (version: string, release: ReleaseNumber): boolean => {
  const parts = versionPartsOf(version);
  return parts !== undefined && isAtLeast(parts, release);
};

/**
 * Tells whether a Next.js version reports how its routes render.
 *
 * A prerelease of the first version that does, such as `16.2.0-canary.3`,
 * comes before it and may lack what that needs. One of a later version, such
 * as `16.6.0-canary.9`, comes after it.
 * @param version - A version such as `16.2.0` or `16.3.0-canary.4`.
 * @returns Whether next-routes-lockfile works with that version.
 */
const supportsAdapters = (version: string): boolean =>
  reaches(version, MINIMUM_RELEASE);

/**
 * Names the failure that a build with an adapter has in an older Next.js and
 * not in a newer one. Without the adapter the same app builds, so the person
 * would look for a mistake of their own that is not there.
 * @param version - The version of the Next.js that the app uses.
 * @returns What to say beside a failed build, or undefined for a version
 *   without such a failure.
 */
const knownFailureOf = (version: string): string | undefined =>
  reaches(version, METADATA_FILES_RELEASE) ? undefined : METADATA_FILES_FAILURE;

export { MINIMUM_NEXT_VERSION, knownFailureOf, locateNext, supportsAdapters };
export type { NextInstall };
