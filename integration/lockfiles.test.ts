import { describe, expect, it, vi } from "vitest";
import { runCli } from "./harness.ts";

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

    // The output comes first: when the routes differ, it says how.
    expect(run.stdout).toBe(
      `✓ fixtures/${fixture}/next-routes.lock matches this build (${String(routes)} routes).\n`,
    );
    // What the build prints goes to stderr, where a person still sees it.
    expect(run.stderr).toContain("▲ Next.js");
    expect(run.code).toBe(0);
  });
});
