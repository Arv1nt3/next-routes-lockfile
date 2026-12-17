import { describe, expect, it, vi } from "vitest";
import { expectRun, runCli } from "./harness.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";
import { makeTempDir } from "../src/shared/temp-dir.fixtures.ts";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_ERROR = 2;
const CHECK = ["check", "--dir", "fixtures/app-router"];

describe("a run that cannot tell how the routes render", () => {
  it("reports a build that fails", async () => {
    expect.hasAssertions();

    const { cwd } = await copyFixture("app-router");
    const run = await runCli([...CHECK, "--", "node", "no-such-script.js"], {
      cwd,
    });

    expect(run.stderr).toContain(
      "✗ The build failed, so its routes could not be recorded.\n",
    );
    expect(run.stderr).toContain(
      "This command exited with code 1:\n\n    node no-such-script.js\n",
    );
    expect(run.stdout).toBe("");
    expect(run.code).toBe(EXIT_ERROR);
  });

  it("reports a build command that does not build the app", async () => {
    expect.hasAssertions();

    // Without `--`, which PowerShell takes out of a command line.
    const run = await runCli([...CHECK, "node", "--version"]);

    expect(run.stderr).toContain(
      "The build finished without reporting its routes.",
    );
    expect(run.code).toBe(EXIT_ERROR);
  });

  it("refuses a static export, which has nothing to lock", async () => {
    expect.hasAssertions();

    const { cwd, lockfile } = await copyFixture("static-export");
    const words = ["update", "--dir", "fixtures/static-export"];
    const run = await runCli(words, { cwd });

    expect(run.stderr).toContain(
      "This app is a static export, which has no routes to lock.",
    );
    expect(run.stderr).toContain('Its next.config sets `output: "export"`.');
    expect(run.stdout).toBe("");
    expect(run.code).toBe(EXIT_ERROR);
    await expect(fs.stat(lockfile)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("preserves an existing lock on a refused export", async () => {
    expect.hasAssertions();

    const { cwd, lockfile } = await copyFixture("static-export");
    const original = "# next-routes-lockfile format 1\n/ static\n";
    await fs.writeFile(lockfile, original);
    const run = await runCli(["update", "--dir", "fixtures/static-export"], {
      cwd,
    });

    expectRun(run, { code: run.code }, { code: EXIT_ERROR });

    expect(run.stderr).toContain("This app is a static export");
    await expect(fs.readFile(lockfile, "utf8")).resolves.toBe(original);
  });
});

describe("a missing directory", () => {
  it("reports a folder that does not exist", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const run = await runCli(["check", "--dir", "no-such-app"], { cwd });

    expect(run.stderr).toContain("no-such-app is not a folder.");
    expect(run.code).toBe(EXIT_ERROR);
  });
});

describe("the command line", () => {
  it("prints its version", async () => {
    expect.hasAssertions();

    const manifest: unknown = JSON.parse(
      await fs.readFile(path.resolve("package.json"), "utf8"),
    );
    const run = await runCli(["--version"]);

    expect(manifest).toMatchObject({ version: run.stdout.trimEnd() });
    expect(run.stdout).toMatch(/^\d+\.\d+\.\d+\n$/u);
    expect(run.code).toBe(0);
  });

  it("explains a command it does not know", async () => {
    expect.hasAssertions();

    const run = await runCli(["build"]);

    expect(run.stderr).toContain(
      "✗ Unknown command `build`. Expected `check` or `update`.\n",
    );
    expect(run.code).toBe(EXIT_ERROR);
  });
});
