import { APP, secondBuild, splitBuild, withChangedId } from "./rebuild.ts";
import { describe, expect, it, vi } from "vitest";
import { expectRun, readReport, runCli } from "./harness.ts";
import type { App } from "./fixture.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_UNSURE = 2;
const UPDATE = ["update", "--dir", APP, "--json", "--"];
const NEXT = path.resolve("node_modules/next/dist/bin/next");

const refused = async (
  app: App,
  command: readonly string[],
  message: string,
): Promise<void> => {
  const before = await fs.readFile(app.lockfile);
  const run = await runCli([...UPDATE, ...command], app);

  expectRun(run, { code: run.code }, { code: EXIT_UNSURE });

  expect(readReport(run)).toMatchObject({ status: "error" });
  expect(run.stdout).toContain(message);
  await expect(fs.readFile(app.lockfile)).resolves.toStrictEqual(before);
};

describe("a command that builds the same app twice", () => {
  it("uses the last complete route set", async () => {
    expect.hasAssertions();

    const app = await copyFixture("existing-adapter");
    const run = await runCli([...UPDATE, secondBuild()], app);

    expectRun(run, { code: run.code }, { code: 0 });

    expect(readReport(run)).toMatchObject({
      added: [{ now: "static", route: "/second" }],
    });
    await expect(fs.readFile(app.lockfile, "utf8")).resolves.toContain(
      "\n/second static\n",
    );
  });

  it.each(["missing", "changed"])(
    "does not commit a build whose final ID is %s",
    async (change) => {
      expect.hasAssertions();

      const app = await copyFixture("existing-adapter");
      await refused(
        app,
        [withChangedId(change)],
        "The recorded routes could not be verified against the finished build.",
      );
    },
  );
});

describe("a partial build", () => {
  it("keeps the complete app lock when only selected pages were built", async () => {
    expect.hasAssertions();

    const app = await copyFixture("existing-adapter");
    await refused(
      app,
      ["node", NEXT, "build", APP, "--debug-build-paths", "app/page.jsx"],
      "The build covered only part of the app",
    );
  });

  it("accepts a compile followed by generation", async () => {
    expect.hasAssertions();

    const app = await copyFixture("existing-adapter");
    const before = await fs.readFile(app.lockfile);
    const run = await runCli([...UPDATE, splitBuild()], app);

    expectRun(run, { code: run.code }, { code: 0 });

    expect(readReport(run)).toMatchObject({ status: "ok" });
    await expect(fs.readFile(app.lockfile)).resolves.toStrictEqual(before);
  });
});
