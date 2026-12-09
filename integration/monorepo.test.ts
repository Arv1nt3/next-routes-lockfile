import { describe, expect, it, vi } from "vitest";
import { expectRun, fixtureDir, nextVersion, runCli } from "./harness.ts";
import type { Run } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

// The part of a run that these tests compare.
interface Said {
  readonly code: unknown;
  /** Whether Next.js stopped on a file of its build that it cannot open. */
  readonly failedOnItsOwn: boolean;
  /** Whether the run named the failure of Next.js beside the failed build. */
  readonly namedFailure: boolean;
  readonly stdout: string;
}

const MONOREPO = fixtureDir("monorepo");

// Next.js 16.3.0 to 16.3.4 cannot finish a build that has both an adapter and
// `output: "standalone"`, which this app has. The same build passes without
// the adapter, so on those versions the command has to name that failure.
const BROKEN_STANDALONE = /^16\.3\.[0-4]$/u;
const FAILURE_OF_NEXT =
  "Next.js 16.3.0 to 16.3.4 have a failure of their own here.";
// What Next.js itself prints when it stops: the error of Node.js about the
// file in the build folder of the app that it cannot open. The text that
// names the failure quotes parts of it, but not this, so a build that fails
// for another reason does not pass for this one.
const MISSING_FILE =
  /Error: ENOENT: no such file or directory, open '[^'\n]*[/\\]apps[/\\]web[/\\]\.next[/\\]next-server\.js\.nft\.json'/u;

const MATCHED: Said = {
  code: 0,
  failedOnItsOwn: false,
  namedFailure: false,
  stdout: "✓ apps/web/next-routes.lock matches this build (2 routes).\n",
};
const NAMED: Said = {
  code: 2,
  failedOnItsOwn: true,
  namedFailure: true,
  stdout: "",
};

const expectedOf = (version: string): Said =>
  BROKEN_STANDALONE.test(version) ? NAMED : MATCHED;

const saidBy = (run: Run): Said => ({
  code: run.code,
  failedOnItsOwn: MISSING_FILE.test(run.stderr),
  namedFailure: run.stderr.includes(FAILURE_OF_NEXT),
  stdout: run.stdout,
});

describe("an app in a folder of a larger repository", () => {
  it("is checked from the root of the repository with --dir", async () => {
    expect.hasAssertions();

    const [run, version] = await Promise.all([
      runCli(["check", "--dir", "apps/web"], { cwd: MONOREPO }),
      nextVersion(),
    ]);

    expectRun(run, saidBy(run), expectedOf(version));
  });

  it("is built with the command of the repository, given after --", async () => {
    expect.hasAssertions();

    // Stands in for a script such as `npm run build --workspace web`. It runs
    // from the root of the repository, as such a script would.
    const build = [
      "node",
      "../../node_modules/next/dist/bin/next",
      "build",
      "apps/web",
    ];
    const [run, version] = await Promise.all([
      runCli(["check", "--dir", "apps/web", "--", ...build], { cwd: MONOREPO }),
      nextVersion(),
    ]);

    expectRun(run, saidBy(run), expectedOf(version));
  });
});
