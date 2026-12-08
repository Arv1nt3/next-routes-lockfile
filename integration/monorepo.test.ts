import { describe, expect, it, vi } from "vitest";
import { fixtureDir, nextVersion, runCli } from "./harness.ts";
import type { Run } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

// The part of a run that these tests compare.
interface Said {
  readonly code: unknown;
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
// What Next.js prints when it stops, which the text above describes.
const MISSING_FILE = "next-server.js.nft.json";

const MATCHED: Said = {
  code: 0,
  namedFailure: false,
  stdout: "✓ apps/web/next-routes.lock matches this build (2 routes).\n",
};
const NAMED: Said = { code: 2, namedFailure: true, stdout: "" };

const expectedOf = (version: string): Said =>
  BROKEN_STANDALONE.test(version) ? NAMED : MATCHED;

const saidBy = (run: Run): Said => ({
  code: run.code,
  namedFailure:
    run.stderr.includes(MISSING_FILE) && run.stderr.includes(FAILURE_OF_NEXT),
  stdout: run.stdout,
});

describe("an app in a folder of a larger repository", () => {
  it("is checked from the root of the repository with --dir", async () => {
    expect.hasAssertions();

    const [run, version] = await Promise.all([
      runCli(["check", "--dir", "apps/web"], { cwd: MONOREPO }),
      nextVersion(),
    ]);

    expect(saidBy(run)).toStrictEqual(expectedOf(version));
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

    expect(saidBy(run)).toStrictEqual(expectedOf(version));
  });
});
