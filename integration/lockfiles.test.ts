import { describe, expect, it, vi } from "vitest";
import { expectOutcome, runCli } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

interface Case {
  readonly fixture: string;
  readonly routes: number;
}

describe("check against the committed lockfile of a fixture", () => {
  it.each<Case>([
    { fixture: "app-router", routes: 17 },
    { fixture: "ppr", routes: 8 },
    { fixture: "pages-router", routes: 13 },
    { fixture: "i18n", routes: 10 },
    { fixture: "base-path", routes: 9 },
    { fixture: "custom-dist-dir", routes: 4 },
    { fixture: "custom-app", routes: 3 },
  ])("passes for $fixture", async ({ fixture, routes }) => {
    expect.hasAssertions();

    const run = await runCli(["check", "--dir", `fixtures/${fixture}`]);

    // When the routes differ, the report says how. When the build fails, what
    // it printed on stderr says why.
    expectOutcome(run, {
      code: 0,
      stdout: `✓ fixtures/${fixture}/next-routes.lock matches this build (${String(routes)} routes).\n`,
    });

    // What the build prints goes to stderr, where a person still sees it.
    expect(run.stderr).toContain("▲ Next.js");
  });
});
