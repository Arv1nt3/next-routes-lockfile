import { REPOSITORY, expectOutcome, runCli } from "./harness.ts";
import { describe, expect, it, vi } from "vitest";
import { listFiles } from "../scripts/check-repository.ts";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

interface Case {
  readonly fixture: string;
  readonly routes: number;
}

const LOCKFILE = "next-routes.lock";

const CHECKED_HERE: readonly Case[] = [
  { fixture: "app-router", routes: 17 },
  { fixture: "ppr", routes: 8 },
  { fixture: "pages-router", routes: 13 },
  { fixture: "i18n", routes: 10 },
  { fixture: "base-path", routes: 9 },
  { fixture: "custom-dist-dir", routes: 4 },
  { fixture: "custom-app", routes: 3 },
];

// The fixtures whose lockfile another file of these tests checks.
const CHECKED_ELSEWHERE: readonly string[] = [
  // Its lockfile is out of date on purpose, for drift.test.ts.
  "drift",
  // Checked by adapters.test.ts, with each form of next.config.
  "existing-adapter",
  // Checked by monorepo.test.ts, from the root of the repository.
  "monorepo/apps/web",
];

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
  it.each<Case>(CHECKED_HERE)(
    "passes for $fixture",
    async ({ fixture, routes }) => {
      expect.hasAssertions();

      const run = await runCli(["check", "--dir", `fixtures/${fixture}`]);

      // When the routes differ, the report says how. When the build fails,
      // what it printed on stderr says why.
      expectOutcome(run, {
        code: 0,
        stdout: `✓ fixtures/${fixture}/${LOCKFILE} matches this build (${String(routes)} routes).\n`,
      });

      // What the build prints goes to stderr, where a person still sees it.
      expect(run.stderr).toContain("▲ Next.js");
    },
  );
});

// A fixture added with a lockfile and no test would pass however far its
// lockfile is from its build. Give it a line in CHECKED_HERE with its number
// of routes, or in CHECKED_ELSEWHERE with the test that checks it.
describe("the fixtures with a lockfile", () => {
  it("are each checked by a test", async () => {
    expect.hasAssertions();

    const checked = [
      ...CHECKED_HERE.map((checkedHere) => checkedHere.fixture),
      ...CHECKED_ELSEWHERE,
    ];

    await expect(foldersWithLockfiles()).resolves.toStrictEqual(
      checked.toSorted(),
    );
  });
});
