import {
  REPOSITORY,
  expectOutcome,
  expectRun,
  nextVersion,
  runCli,
} from "./harness.ts";
import { appsIn, foldersWithLockfiles } from "./discovery.ts";
import { describe, expect, it, vi } from "vitest";
import type { Run } from "./harness.ts";
import { expectStandalone } from "./standalone.ts";
import { listFiles } from "../scripts/check-repository.ts";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

interface Case {
  readonly fixture: string;
  readonly routes: number;
  /** Whether the app has `output: "standalone"`. */
  readonly standalone?: true;
}

const LOCKFILE = "next-routes.lock";
const EXIT_DIFFERENT = 1;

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

// A static export reports no routes that a lockfile can hold, so this one
// fixture app has none.
const STATIC_EXPORT = "static-export";

// Listing with Git leaves out the files that the builds write.
const FIXTURES = path.join(REPOSITORY, "fixtures");

const expectMatching = (run: Run, version: string, checked: Case): void => {
  const dir = `fixtures/${checked.fixture}`;
  if (checked.standalone === true) {
    expectStandalone(run, version, dir);
    return;
  }
  expectOutcome(run, {
    code: 0,
    stdout: `✓ ${dir}/${LOCKFILE} matches this build (${String(checked.routes)} routes).\n`,
  });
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
    expectMatching(run, version, checked);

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
// its lockfile is from its build, and one added without a lockfile would
// never be built. The tests above check each lockfile themselves, so that no
// lockfile counts as checked by a test that no longer checks it.
describe("the fixture apps", () => {
  it("are found by their config or their pages, at the top of each app", () => {
    expect.hasAssertions();

    expect(
      appsIn([
        "app-router/app/blog/pages/page.jsx",
        "configured/next.config.ts",
        "monorepo/apps/web/next.config.mjs",
        "monorepo/apps/web/app/page.jsx",
        "pages-only/pages/index.jsx",
        "source/src/app/page.jsx",
        "typescript/config.ts",
        "typescript/tsconfig.json",
      ]),
    ).toStrictEqual([
      "app-router",
      "configured",
      "monorepo/apps/web",
      "pages-only",
      "source",
    ]);
  });

  it("each have a lockfile, but the static export", async () => {
    expect.hasAssertions();

    const files = await listFiles(FIXTURES);
    const apps = appsIn(files);

    expect(apps).toContain(STATIC_EXPORT);
    expect(apps.filter((app) => app !== STATIC_EXPORT)).toStrictEqual(
      foldersWithLockfiles(files),
    );
  });

  it("with a lockfile are each checked above", async () => {
    expect.hasAssertions();

    const checked = [
      ...MATCHING.map((matching) => matching.fixture),
      OUT_OF_DATE,
    ];
    const files = await listFiles(FIXTURES);

    expect(foldersWithLockfiles(files)).toStrictEqual(checked.toSorted());
  });
});
