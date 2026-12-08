import { describe, expect, it, vi } from "vitest";
import { env, execPath } from "node:process";
import type { BuildCommand } from "./run-build.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { runBuild } from "./run-build.js";

vi.setConfig({ testTimeout: 20_000 });

// A stand-in for a build: a Node.js script that runs in `cwd`.
const scriptOf = (cwd: string, source: string): BuildCommand => ({
  arguments: ["--eval", source],
  cwd,
  file: execPath,
  shell: false,
});

describe(runBuild, () => {
  it("reports a build that exits with zero as a success", async () => {
    expect.hasAssertions();

    const command = scriptOf(await makeTempDir(), "process.exit(0)");

    await expect(runBuild(command, env)).resolves.toBe(true);
  });

  it("reports a build that exits with another code as a failure", async () => {
    expect.hasAssertions();

    const command = scriptOf(await makeTempDir(), "process.exit(3)");

    await expect(runBuild(command, env)).resolves.toBe(false);
  });

  it("reports a build that a signal ended as a failure", async () => {
    expect.hasAssertions();

    const command = scriptOf(await makeTempDir(), "process.kill(process.pid)");

    await expect(runBuild(command, env)).resolves.toBe(false);
  });

  it("runs the build in its folder with its environment", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const command = scriptOf(
      cwd,
      'require("node:fs").writeFileSync("seen.txt", process.env.GREETING)',
    );
    await runBuild(command, { ...env, GREETING: "hello" });

    await expect(fs.readFile(path.join(cwd, "seen.txt"), "utf8")).resolves.toBe(
      "hello",
    );
  });

  it("runs a command line through a shell when asked to", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const command = {
      arguments: [],
      cwd,
      file: "node --eval \"require('node:fs').writeFileSync('shell.txt', 'ran')\"",
      shell: true,
    };

    await expect(runBuild(command, env)).resolves.toBe(true);
    await expect(
      fs.readFile(path.join(cwd, "shell.txt"), "utf8"),
    ).resolves.toBe("ran");
  });
});

describe("runBuild with a variable that is set to nothing", () => {
  it("starts the build without that variable", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const command = scriptOf(
      cwd,
      'require("node:fs").writeFileSync("seen.txt", String("GREETING" in process.env))',
    );
    await runBuild(command, { ...env, GREETING: undefined });

    await expect(fs.readFile(path.join(cwd, "seen.txt"), "utf8")).resolves.toBe(
      "false",
    );
  });
});
