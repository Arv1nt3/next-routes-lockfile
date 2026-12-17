import { describe, expect, it, vi } from "vitest";
import { fixtureDir, nextVersion, runCli } from "./harness.ts";
import { expectStandalone } from "./standalone.ts";

vi.setConfig({ testTimeout: 300_000 });

const MONOREPO = fixtureDir("monorepo");

describe("an app in a folder of a larger repository", () => {
  it("is checked from the root of the repository with --dir", async () => {
    expect.hasAssertions();

    const [run, version] = await Promise.all([
      runCli(["check", "--dir", "apps/web"], { cwd: MONOREPO }),
      nextVersion(),
    ]);

    expectStandalone(run, version, "apps/web");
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

    expectStandalone(run, version, "apps/web");
  });
});
