import { describe, expect, it, vi } from "vitest";
import { fixtureDir, runCli } from "./harness.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_ERROR = 2;
const ADAPTER = path.join(fixtureDir("existing-adapter"), "adapter.mjs");

// The fixture adapter writes this file when its `onBuildComplete` runs, with
// the config value that its `modifyConfig` sets.
const readAdapterReport = async (distDir: string): Promise<unknown> => {
  const report: unknown = JSON.parse(
    await fs.readFile(path.join(distDir, "fixture-adapter.json"), "utf8"),
  );
  return report;
};

describe("an app whose next.config wraps its adapter", () => {
  it("keeps an adapter set in next.config working, through withRoutesLockfile", async () => {
    expect.hasAssertions();

    const distDir = path.join(fixtureDir("existing-adapter"), ".next");
    await fs.rm(distDir, { force: true, recursive: true });
    const run = await runCli(["check", "--dir", "fixtures/existing-adapter"]);

    expect(run.stdout).toBe(
      "✓ fixtures/existing-adapter/next-routes.lock matches this build (2 routes).\n",
    );
    await expect(readAdapterReport(distDir)).resolves.toMatchObject({
      poweredByHeader: false,
    });
  });

  it("does the same for a next.config that exports a function", async () => {
    expect.hasAssertions();

    const distDir = path.join(fixtureDir("existing-adapter"), ".next");
    await fs.rm(distDir, { force: true, recursive: true });
    const run = await runCli(["check", "--dir", "fixtures/existing-adapter"], {
      environment: { FIXTURE_CONFIG_FUNCTION: "1" },
    });

    expect(run.stdout).toBe(
      "✓ fixtures/existing-adapter/next-routes.lock matches this build (2 routes).\n",
    );
    await expect(readAdapterReport(distDir)).resolves.toMatchObject({
      poweredByHeader: false,
    });
  });
});

describe("an app whose adapter is not wrapped in next.config", () => {
  it("keeps an adapter set with NEXT_ADAPTER_PATH working", async () => {
    expect.hasAssertions();

    const distDir = path.join(fixtureDir("custom-dist-dir"), "build");
    await fs.rm(distDir, { force: true, recursive: true });
    const run = await runCli(["check", "--dir", "fixtures/custom-dist-dir"], {
      environment: { NEXT_ADAPTER_PATH: ADAPTER },
    });

    expect(run.stdout).toBe(
      "✓ fixtures/custom-dist-dir/next-routes.lock matches this build (3 routes).\n",
    );
    await expect(readAdapterReport(distDir)).resolves.toMatchObject({
      poweredByHeader: false,
    });
  });

  it("says what to do when next.config sets an adapter without the wrapper", async () => {
    expect.hasAssertions();

    const run = await runCli(["check", "--dir", "fixtures/existing-adapter"], {
      environment: { FIXTURE_UNWRAPPED: "1" },
    });

    expect(run.stderr).toContain(
      "The build finished without reporting its routes.",
    );
    expect(run.stderr).toContain("Wrap the config with `withRoutesLockfile`");
    expect(run.stdout).toBe("");
    expect(run.code).toBe(EXIT_ERROR);
  });
});
