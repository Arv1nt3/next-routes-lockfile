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
const PUBLISHED =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/u;
// A numeric component that loses precision could select a different release.
const validVersion = (version: string): boolean => {
  const stable = version.replace(/-.*$/u, "");
  const prerelease = version.slice(stable.length + NEXT);
  return (
    PUBLISHED.test(version) &&
    stable.split(".").every((part) => Number.isSafeInteger(Number(part))) &&
    !/(?:^|\.)0\d+(?:\.|$)/u.test(prerelease)
  );
};
const consistent = (published: readonly string[]): boolean =>
  new Set(published).size === published.length &&
  published.every((version) => validVersion(version));

// GitHub runs at most 256 jobs of one matrix, and the canary takes one.
const MATRIX_LIMIT = 256;
const CANARY = "canary";
const ROOM_FOR_RELEASES = MATRIX_LIMIT - NEXT;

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

/**
 * Shares versions out among at most a number of jobs. Past that number, one
 * job builds several versions in turn, so that every version is still built.
 * @param versions - The versions, from old to new.
 * @param room - How many jobs there may be.
 * @returns For each job, its versions from old to new, between spaces.
 */
const batched = (versions: readonly string[], room: number): string[] => {
  const size = Math.ceil(versions.length / room);
  const batches: string[] = [];
  for (let start = 0; start < versions.length; start += size) {
    batches.push(versions.slice(start, start + size).join(" "));
  }
  return batches;
};

const isMode = (text: string): text is Mode =>
  text === "all" || text === "some";

const printPublished = (
  mode: Mode,
  published: readonly string[],
  { errors, output }: { readonly output: Output; readonly errors: Output },
): number => {
  if (!consistent(published)) {
    errors.write(
      "The Next.js registry list contains duplicate or malformed versions. Inspect npm view next versions --json and retry the job.\n",
    );
    return EXIT_INCOMPLETE;
  }
  const versions = selectNextVersions(published, mode);
  if (versions[0] !== OLDEST_NEXT_VERSION) {
    errors.write(
      `The versions of Next.js given do not include ${OLDEST_NEXT_VERSION}, so the list from npm is not complete, and a matrix built from it would leave versions out. Run the job again.\n`,
    );
    return EXIT_INCOMPLETE;
  }
  output.write(
    `${JSON.stringify([...batched(versions, ROOM_FOR_RELEASES), CANARY])}\n`,
  );
  return EXIT_DONE;
};

/**
 * Prints the versions for the matrix of the job that builds the fixtures
 * with other versions of Next.js: the releases the mode picks, shared out
 * among at most 255 jobs, then canary.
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
  return printPublished(mode, published, { errors, output });
};

export { OLDEST_NEXT_VERSION, batched, printNextMatrix, selectNextVersions };
