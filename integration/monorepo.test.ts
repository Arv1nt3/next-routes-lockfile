import { describe, expect, it, vi } from "vitest";
import { fixtureDir, runCli } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

const MONOREPO = fixtureDir("monorepo");
const MATCHES = "✓ apps/web/next-routes.lock matches this build (2 routes).\n";

describe("an app in a folder of a larger repository", () => {
  it("is checked from the root of the repository with --dir", async () => {
    expect.hasAssertions();

    const run = await runCli(["check", "--dir", "apps/web"], { cwd: MONOREPO });

    expect(run.stdout).toBe(MATCHES);
    expect(run.code).toBe(0);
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
    const run = await runCli(["check", "--dir", "apps/web", "--", ...build], {
      cwd: MONOREPO,
    });

    expect(run.stdout).toBe(MATCHES);
    expect(run.code).toBe(0);
  });
});
