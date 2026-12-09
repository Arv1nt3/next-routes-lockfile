import { describe, expect, it, vi } from "vitest";
import { expectOutcome, runCli } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

interface Case {
  readonly fixture: string;
  readonly routes: number;
}

const NEXT_BIN = "node_modules/next/dist/bin/next";

// Next.js 16 builds with Turbopack unless `--webpack` is given, and the other
// tests build that way. The two bundlers hand the adapter different outputs in
// places: the ids of edge pages in the Pages Router differ, for one. The
// lockfile has to be the same with either, so these apps are built with
// webpack too, against the same committed lockfile. They are the ones where
// the outputs differ most: edge pages, Cache Components, and locales.
describe("check of a build made with webpack", () => {
  it.each<Case>([
    { fixture: "pages-router", routes: 13 },
    { fixture: "ppr", routes: 8 },
    { fixture: "i18n", routes: 10 },
  ])("passes for $fixture", async ({ fixture, routes }) => {
    expect.hasAssertions();

    const dir = `fixtures/${fixture}`;
    const run = await runCli([
      "check",
      "--dir",
      dir,
      "--",
      "node",
      NEXT_BIN,
      "build",
      dir,
      "--webpack",
    ]);

    expectOutcome(run, {
      code: 0,
      stdout: `✓ ${dir}/next-routes.lock matches this build (${String(routes)} routes).\n`,
    });

    expect(run.stderr).toContain("(webpack)");
  });
});
