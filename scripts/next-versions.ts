/** A release of Next.js, as the numbers of its version. */
interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/**
 * How many releases a run of CI builds: `all` of them, or `some`, which are
 * the oldest supported one and the newest patch of every minor version.
 */
type Mode = "all" | "some";

/** Where the result is printed. */
interface Output {
  readonly write: (text: string) => unknown;
}

const EXIT_DONE = 0;
const EXIT_INCOMPLETE = 1;
const EXIT_USAGE = 2;

const NEXT = 1;

// The oldest Next.js that the command accepts. A test keeps it equal to the
// minimum that the command itself enforces.
const OLDEST: Version = { major: 16, minor: 2, patch: 0 };

// A release. A canary or any other prerelease has a hyphen and is left out.
const RELEASE = /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)$/u;

const textOf = (version: Version): string =>
  `${version.major}.${version.minor}.${version.patch}`;

/** The oldest version of Next.js that CI builds. */
const OLDEST_NEXT_VERSION: string = textOf(OLDEST);

const releaseOf = (text: string): Version[] => {
  const groups = RELEASE.exec(text)?.groups;
  return groups === undefined
    ? []
    : [
        {
          major: Number(groups["major"]),
          minor: Number(groups["minor"]),
          patch: Number(groups["patch"]),
        },
      ];
};

// By number, so that 16.10.0 comes after 16.9.0.
const compare = (left: Version, right: Version): number => {
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  return left.patch - right.patch;
};

const sameMinor = (left: Version, right: Version): boolean =>
  left.major === right.major && left.minor === right.minor;

// In a list sorted from old to new, the newest patch of a minor version is
// followed by another minor version or by nothing.
const isNewestPatch = (version: Version, next: Version | undefined): boolean =>
  next === undefined || !sameMinor(version, next);

/**
 * Picks the releases of Next.js that a run of CI builds.
 * @param published - Every version on npm, prereleases included.
 * @param mode - Whether to pick all releases or some.
 * @returns The versions, from old to new.
 */
const selectNextVersions = (
  published: readonly string[],
  mode: Mode,
): string[] => {
  const releases = published
    .flatMap((text) => releaseOf(text))
    .filter((version) => compare(version, OLDEST) >= 0)
    .toSorted(compare);
  const picked =
    mode === "all"
      ? releases
      : releases.filter(
          (version, index) =>
            compare(version, OLDEST) === 0 ||
            isNewestPatch(version, releases.at(index + NEXT)),
        );
  return picked.map((version) => textOf(version));
};

const isMode = (text: string): text is Mode =>
  text === "all" || text === "some";

/**
 * Prints the versions for the matrix of the job that builds the fixtures
 * with other versions of Next.js: the releases the mode picks, then canary.
 * @param args - The mode, then every version on npm.
 * @param output - Where the versions are printed, as a JSON list.
 * @param errors - Where a problem is printed.
 * @returns The exit code: 0 when the versions were printed.
 */
const printNextMatrix = (
  args: readonly string[],
  output: Output,
  errors: Output,
): number => {
  const [mode = "", ...published] = args;
  if (!isMode(mode)) {
    errors.write(
      `"${mode}" is not a mode. Give all or some, then the versions of Next.js: node scripts/next-matrix.ts some $(npm view next versions --json | jq --raw-output '.[]')\n`,
    );
    return EXIT_USAGE;
  }
  const versions = selectNextVersions(published, mode);
  if (versions[0] !== OLDEST_NEXT_VERSION) {
    errors.write(
      `The versions of Next.js given do not include ${OLDEST_NEXT_VERSION}, so the list from npm is not complete, and a matrix built from it would leave versions out. Run the job again.\n`,
    );
    return EXIT_INCOMPLETE;
  }
  output.write(`${JSON.stringify([...versions, "canary"])}\n`);
  return EXIT_DONE;
};

export { OLDEST_NEXT_VERSION, printNextMatrix, selectNextVersions };
