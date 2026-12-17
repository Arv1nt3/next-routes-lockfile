import {
  REPOSITORY,
  expectOutcome,
  fixtureDir,
  runCli,
  runNode,
} from "./harness.ts";
import { describe, expect, it, vi } from "vitest";
import type { App } from "./fixture.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_ERROR = 2;
const ADAPTER = path.join(fixtureDir("existing-adapter"), "adapter.mjs");

// The fixture adapter writes this file when its `onBuildComplete` runs, with
// the config value that its `modifyConfig` sets.
const readAdapterReport = async (distDir: string): Promise<unknown> => {
  // A second completion would append a second JSON object, which fails
  // to parse as a single report even if the two were identical.
  const report: unknown = JSON.parse(
    await fs.readFile(path.join(distDir, "fixture-adapter.json"), "utf8"),
  );

  expect(report).toHaveProperty("pages", expect.arrayContaining(["/visitor"]));

  return report;
};

// The forms of a next.config that Next.js accepts. The fixture exports the one
// that FIXTURE_CONFIG names, wrapped with `withRoutesLockfile`.
const WRAPPED_CONFIGS = [
  { config: "object", form: "an object" },
  { config: "function", form: "a function" },
  { config: "async", form: "an async function" },
  { config: "promise", form: "a promise" },
  {
    config: "class",
    form: "an instance of a class that a later plugin reads",
  },
  {
    config: "experimental",
    form: "an object with its adapter under experimental",
  },
] as const;

describe("an app whose next.config wraps its adapter", () => {
  it.each(WRAPPED_CONFIGS)(
    "keeps the adapter working when next.config exports $form",
    async ({ config }) => {
      expect.hasAssertions();

      const { cwd, dir } = await copyFixture("existing-adapter");
      const distDir = path.join(dir, ".next");
      const run = await runCli(
        ["check", "--dir", "fixtures/existing-adapter"],
        { cwd, environment: { FIXTURE_CONFIG: config } },
      );

      expectOutcome(run, {
        code: 0,
        stdout:
          "✓ fixtures/existing-adapter/next-routes.lock matches this build (2 routes).\n",
      });

      await expect(readAdapterReport(distDir)).resolves.toMatchObject({
        adapterPath: path.join(dir, "adapter.mjs"),
        poweredByHeader: false,
      });
    },
  );
});

describe("an app whose adapter is not wrapped in next.config", () => {
  it("keeps an adapter set with NEXT_ADAPTER_PATH working", async () => {
    expect.hasAssertions();

    const { cwd, dir } = await copyFixture("custom-dist-dir");
    const distDir = path.join(dir, "build");
    const run = await runCli(["check", "--dir", "fixtures/custom-dist-dir"], {
      cwd,
      environment: { NEXT_ADAPTER_PATH: ADAPTER },
    });

    expectOutcome(run, {
      code: 0,
      stdout:
        "✓ fixtures/custom-dist-dir/next-routes.lock matches this build (4 routes).\n",
    });

    await expect(readAdapterReport(distDir)).resolves.toMatchObject({
      adapterPath: ADAPTER,
      poweredByHeader: false,
    });
  });

  it("says what to do when next.config sets an adapter without the wrapper", async () => {
    expect.hasAssertions();

    const run = await runCli(["check", "--dir", "fixtures/existing-adapter"], {
      environment: { FIXTURE_CONFIG: "unwrapped" },
    });

    expect(run.stderr).toContain(
      "The build finished without reporting its routes.",
    );
    expect(run.stderr).toContain("Wrap the config with `withRoutesLockfile`");
    expect(run.stdout).toBe("");
    expect(run.code).toBe(EXIT_ERROR);
  });
});

const nativeBuild = async ({
  cwd,
  dir,
}: App): Promise<{ readonly report: unknown; readonly trace: string }> => {
  const environment = {
    FIXTURE_CONFIG: "unused",
    FIXTURE_TRACE: path.join(cwd, "native.jsonl"),
  };
  const args = [
    path.join(REPOSITORY, "node_modules/next/dist/bin/next"),
    "build",
    "fixtures/existing-adapter",
  ];
  const native = await runNode(args, { cwd, environment });

  expect(native.code).toBe(0);

  const dist = path.join(dir, ".next");
  const expected = await readAdapterReport(dist);
  await fs.rm(dist, { recursive: true });
  return {
    report: expected,
    trace: await fs.readFile(environment.FIXTURE_TRACE, "utf8"),
  };
};

describe("an unused wrapped config", () => {
  it("runs the same adapter hooks as the native build", async () => {
    expect.hasAssertions();

    const app = await copyFixture("existing-adapter");
    const expected = await nativeBuild(app);
    const dist = path.join(app.dir, ".next");
    const trace = path.join(app.cwd, "recorded.jsonl");
    const recorded = await runCli(
      ["check", "--dir", "fixtures/existing-adapter"],
      {
        cwd: app.cwd,
        environment: { FIXTURE_CONFIG: "unused", FIXTURE_TRACE: trace },
      },
    );

    expect(recorded.code).toBe(0);
    await expect(readAdapterReport(dist)).resolves.toStrictEqual(
      expected.report,
    );
    await expect(fs.readFile(trace, "utf8")).resolves.toBe(expected.trace);
  });
});
