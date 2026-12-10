import {
  REPOSITORY,
  breaksStandaloneBuilds,
  expectOutcome,
  expectRun,
  nextVersion,
  runCli,
} from "./harness.ts";
import { describe, expect, it, vi } from "vitest";
import { listFiles } from "../scripts/check-repository.ts";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

interface Case {
  readonly fixture: string;
  readonly routes: number;
  /** Whether the app has `output: "standalone"`. */
  readonly standalone?: true;
}

/** How a run of `check` ends, and what it prints on stdout. */
interface Outcome {
  readonly code: number;
  readonly stdout: string;
}

const LOCKFILE = "next-routes.lock";
const EXIT_DIFFERENT = 1;
const EXIT_UNSURE = 2;

// Every fixture whose lockfile matches its build. Other files of these tests
// build some of them again in other ways, such as with each form of
// next.config or from the root of the monorepo.
const MATCHING: readonly Case[] = [
  { fixture: "app-router", routes: 17 },
  { fixture: "ppr", routes: 8 },
  { fixture: "pages-router", routes: 13 },
  { fixture: "i18n", routes: 10 },
  { fixture: "base-path", routes: 9 },
  { fixture: "custom-dist-dir", routes: 4 },
  { fixture: "custom-app", routes: 3 },
  { fixture: "existing-adapter", routes: 2 },
  { fixture: "monorepo/apps/web", routes: 2, standalone: true },
];

// The fixture whose lockfile is out of date on purpose. drift.test.ts reads
// the rest of its report.
const OUT_OF_DATE = "drift";
const DRIFT_HEADLINE = `✗ fixtures/${OUT_OF_DATE}/${LOCKFILE} does not match this build: 5 routes differ.\n`;

// On the releases of Next.js that stop a standalone build with an adapter,
// the command names that failure on stderr and prints no report.
const FAILED_IN_NEXT: Outcome = { code: EXIT_UNSURE, stdout: "" };

const expectedOf = (checked: Case, version: string): Outcome =>
  checked.standalone === true && breaksStandaloneBuilds(version)
    ? FAILED_IN_NEXT
    : {
        code: 0,
        stdout: `✓ fixtures/${checked.fixture}/${LOCKFILE} matches this build (${String(checked.routes)} routes).\n`,
      };

// Every folder under `fixtures` that holds a lockfile, as a path from there:
// the files of that name that Git tracks or would track when added. What a
// build writes, which Git ignores, is left out, and so is a folder of an app
// that is named like the lockfile.
const foldersWithLockfiles = async (): Promise<string[]> => {
  const files = await listFiles(path.join(REPOSITORY, "fixtures"));
  return files
    .filter((file) => path.posix.basename(file) === LOCKFILE)
    .map((file) => path.posix.dirname(file))
    .toSorted();
};

describe("check against the committed lockfile of a fixture", () => {
  it.each<Case>(MATCHING)("passes for $fixture", async (checked) => {
    expect.hasAssertions();

    const [run, version] = await Promise.all([
      runCli(["check", "--dir", `fixtures/${checked.fixture}`]),
      nextVersion(),
    ]);

    // When the routes differ, the report says how. When the build fails,
    // what it printed on stderr says why.
    expectOutcome(run, expectedOf(checked, version));

    // What the build prints goes to stderr, where a person still sees it.
    expect(run.stderr).toContain("▲ Next.js");
  });

  it("fails for the fixture whose lockfile is out of date", async () => {
    expect.hasAssertions();

    const run = await runCli(["check", "--dir", `fixtures/${OUT_OF_DATE}`]);

    expectRun(
      run,
      { code: run.code, headline: run.stdout.slice(0, DRIFT_HEADLINE.length) },
      { code: EXIT_DIFFERENT, headline: DRIFT_HEADLINE },
    );
  });
});

// A fixture added with a lockfile and no line above would pass however far
// its lockfile is from its build. The tests above check each lockfile
// themselves, so that no lockfile counts as checked by a test that no longer
// checks it.
describe("the fixtures with a lockfile", () => {
  it("are each checked above", async () => {
    expect.hasAssertions();

    const checked = [
      ...MATCHING.map((matching) => matching.fixture),
      OUT_OF_DATE,
    ];

    await expect(foldersWithLockfiles()).resolves.toStrictEqual(
      checked.toSorted(),
    );
  });
});
