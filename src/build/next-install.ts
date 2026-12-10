import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { isRecord } from "../shared/guards.js";
import { messageOf } from "../shared/errors.js";
import path from "node:path";
import { visibly } from "../report/quoting.js";

/** The Next.js that an app builds with. */
interface NextInstall {
  /** The script that the `next` command runs. */
  readonly bin: string;
  readonly version: string;
}

// A release, such as 16.2.0. Semver compares its numbers one by one.
interface Release {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

interface Version extends Release {
  /** The part after `-`, such as `canary.3`; undefined for a release. */
  readonly prerelease: string | undefined;
}

// The Adapter API, which reports how routes render, is stable since 16.2.0.
const MINIMUM_RELEASE: Release = { major: 16, minor: 2, patch: 0 };

/** The oldest Next.js that next-routes-lockfile works with. */
const MINIMUM_NEXT_VERSION: string = [
  MINIMUM_RELEASE.major,
  MINIMUM_RELEASE.minor,
  MINIMUM_RELEASE.patch,
].join(".");

// The first release that builds, with an adapter attached, an app that has a
// metadata file in a folder below a dynamic segment.
const METADATA_FILES_RELEASE: Release = { major: 16, minor: 3, patch: 0 };

const METADATA_FILES_FAILURE =
  'Next.js before 16.3.0 has a failure of its own here. With an adapter attached, it cannot build a metadata file such as `icon.png` or `opengraph-image.png` in a folder below a dynamic segment, and it stops with "Invariant: failed to find source route" and the path of that file, such as `/blog/[slug]/icon.png`. If that is what the build printed, upgrade Next.js to 16.3.0 or newer, for example with `npm install next@latest`.';

// The first release after 16.3.0 that finishes, with an adapter attached, a
// build of an app that has `output: "standalone"`. The releases before 16.3.0
// finish it too.
const STANDALONE_RELEASE: Release = { major: 16, minor: 3, patch: 5 };

const STANDALONE_FAILURE =
  'Next.js 16.3.0 to 16.3.4 have a failure of their own here. With an adapter attached, they cannot finish the build of an app that has `output: "standalone"` in its `next.config`, and they stop with "ENOENT: no such file or directory" for the file `next-server.js.nft.json`. If that is what the build printed, upgrade Next.js to 16.3.5 or newer, for example with `npm install next@latest`.';

// A semver version: three numbers without a leading zero, then a prerelease
// after `-` and a build after `+`, each of words joined by dots. A word of the
// prerelease that is all digits is a number too, without a leading zero. The
// build does not count.
const VERSION =
  /^(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)(?:-(?<prerelease>(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?$/u;

// What Node.js says when a package is not installed where it looks.
const MODULE_NOT_FOUND = "MODULE_NOT_FOUND";

const FULL_STOP_AT_END = /\.$/u;

// A version that is empty or damaged would be compared as if it were older
// than any release, and the person told to upgrade a Next.js that needs
// installing again. Node.js has resolved the file already, and it refuses
// one that does not hold an object, so only the field can be wrong here.
const versionOf = (manifest: unknown): string | undefined =>
  isRecord(manifest) &&
  typeof manifest["version"] === "string" &&
  VERSION.test(manifest["version"])
    ? manifest["version"]
    : undefined;

// A copy or a cleanup can leave the package file without the script of the
// `next` command, or with a folder in its place, and the build would then
// stop before it starts.
const checkScript = async (bin: string): Promise<void> => {
  const stats = await fs.stat(bin);
  if (!stats.isFile()) {
    throw new Error(`${bin} is not a file`);
  }
  await fs.access(bin, fs.constants.R_OK);
};

// Next.js is looked up the way the app itself would find it, so a copy that a
// monorepo hoists to its root is found too.
const readInstall = async (projectDir: string): Promise<NextInstall> => {
  const fromProject = createRequire(path.join(projectDir, "package.json"));
  const manifestFile = fromProject.resolve("next/package.json");
  const manifest: unknown = JSON.parse(String(await fs.readFile(manifestFile)));
  const version = versionOf(manifest);
  if (version === undefined) {
    throw new Error(`${manifestFile} names no version that can be read`);
  }
  const bin = path.join(path.dirname(manifestFile), "dist", "bin", "next");
  await checkScript(bin);
  return { bin, version };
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
 *   that is not JSON or names no version that can be read, or a package
 *   whose script of the `next` command is missing, is not a file or cannot
 *   be read. The message says why.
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
      `Cannot read the Next.js that ${visibly(projectDir)} uses: ${visibly(reason)}.`,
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

// A prerelease of a release comes before it, which it leads up to. One of a
// later patch comes after it.
const reachesPatch = (version: Version, patch: number): boolean =>
  version.patch > patch ||
  (version.patch === patch && version.prerelease === undefined);

// The first number that differs decides.
const isAtLeast = (version: Version, release: Release): boolean =>
  version.major > release.major ||
  (version.major === release.major &&
    (version.minor > release.minor ||
      (version.minor === release.minor &&
        reachesPatch(version, release.patch))));

const reaches = (version: string, release: Release): boolean => {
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
 *
 * The two failures are of releases that follow each other, so a version has
 * at most one.
 * @param version - The version of the Next.js that the app uses.
 * @returns What to say beside a failed build, or undefined for a version
 *   without such a failure.
 */
const knownFailureOf = (version: string): string | undefined => {
  if (!reaches(version, METADATA_FILES_RELEASE)) {
    return METADATA_FILES_FAILURE;
  }
  return reaches(version, STANDALONE_RELEASE) ? undefined : STANDALONE_FAILURE;
};

export { MINIMUM_NEXT_VERSION, knownFailureOf, locateNext, supportsAdapters };
export type { NextInstall };
