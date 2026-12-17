import { describe, expect, it, vi } from "vitest";
import process, { env, execPath, platform } from "node:process";
import { runBuild, runnerFor } from "./run-build.js";
import type { BuildCommand } from "./run-build.js";
import childProcess from "node:child_process";
import { commandLineOf } from "../shared/shell.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 20_000 });

// A stand-in for a build: a Node.js script that runs in `cwd`.
const scriptOf = (cwd: string, source: string): BuildCommand => ({
  arguments: ["--eval", source],
  cwd,
  file: execPath,
  shell: false,
  text: "node --eval",
});

// The file descriptor of the standard error stream.
const STDERR = 2;
// Where the arguments of `spawn` have the options of the process.
const OPTIONS = 2;
const EXIT_CODE = 3;

describe("runBuild and what the build prints", () => {
  it("starts the build with both of its output streams on the error stream, so that the output holds only the report", async () => {
    expect.hasAssertions();

    const started = vi.spyOn(childProcess, "spawn");
    await runBuild(scriptOf(await makeTempDir(), "process.exit(0)"), env);
    const options: unknown = started.mock.calls.at(0)?.at(OPTIONS);
    started.mockRestore();

    expect(options).toMatchObject({
      detached: platform !== "win32",
      stdio: ["inherit", STDERR, STDERR],
      windowsHide: true,
    });
  });
});

describe("runBuild for a build that a signal stopped", () => {
  it("gives the name of the signal, since the process has no exit code", async () => {
    expect.hasAssertions();

    // A stand-in process that ends the way one stopped by a signal does, on
    // every system: Windows has no signals to stop a real one with.
    const child = new childProcess.ChildProcess();
    const started = vi.spyOn(childProcess, "spawn").mockImplementation(() => {
      queueMicrotask(() => {
        child.emit("close", JSON.parse("null"), "SIGTERM");
      });
      return child;
    });
    const exit = await runBuild(scriptOf(await makeTempDir(), ""), env);
    started.mockRestore();

    expect(exit).toBe("SIGTERM");
  });
});

describe(runBuild, () => {
  it("reports a build that exits with zero as a success", async () => {
    expect.hasAssertions();

    const command = scriptOf(await makeTempDir(), "process.exit(0)");

    await expect(runBuild(command, env)).resolves.toBe(0);
  });

  it("gives the code that a failed build exits with", async () => {
    expect.hasAssertions();

    const command = scriptOf(await makeTempDir(), "process.exit(3)");

    await expect(runBuild(command, env)).resolves.toBe(EXIT_CODE);
  });

  it("fails with the error of the system for a program that cannot be started", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const command: BuildCommand = {
      ...scriptOf(cwd, ""),
      file: path.join(cwd, "no-such-program"),
    };

    await expect(runBuild(command, env)).rejects.toThrow("ENOENT");
  });

  it("reports a build that a signal ended as a failure", async () => {
    expect.hasAssertions();

    // Windows has no signals: the process ends with an exit code there.
    const command = scriptOf(await makeTempDir(), "process.kill(process.pid)");

    await expect(runBuild(command, env)).resolves.not.toBe(0);
  });

  it("runs the build in its folder with its environment", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const command = scriptOf(
      cwd,
      'require("node:fs/promises").writeFile("seen.txt", process.env.GREETING)',
    );
    await runBuild(command, { ...env, GREETING: "hello" });

    await expect(fs.readFile(path.join(cwd, "seen.txt"), "utf8")).resolves.toBe(
      "hello",
    );
  });

  it("runs a command line through a shell when asked to", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const line =
      "node --eval \"require('node:fs/promises').writeFile('shell.txt', 'ran')\"";
    const command = { arguments: [], cwd, file: line, shell: true, text: line };

    await expect(runBuild(command, env)).resolves.toBe(0);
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
      'require("node:fs/promises").writeFile("seen.txt", String("GREETING" in process.env))',
    );
    await runBuild(command, { ...env, GREETING: undefined });

    await expect(fs.readFile(path.join(cwd, "seen.txt"), "utf8")).resolves.toBe(
      "false",
    );
  });
});

// Text that a shell would act on if it were not quoted.
const SHELL_WORDS = [
  "two words",
  "a&&b|c",
  "it's",
  'say "hi"',
  "100%",
  "%PATH%",
  "$HOME",
  "back\\slash\\",
  "",
  "(x)",
  "a^b",
  "<in>",
  "wow!",
  "*.js",
  'x" & echo no & "',
];
const WRITE_WORDS =
  "require('node:fs/promises').writeFile('words.json', JSON.stringify(process.argv.slice(1)))";

describe("runBuild with a command of several words", () => {
  it("hands every word to the program as it was given", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const line = commandLineOf(
      [execPath, "--eval", WRITE_WORDS, ...SHELL_WORDS],
      platform,
    );
    const command = { arguments: [], cwd, file: line, shell: true, text: line };

    await expect(runBuild(command, env)).resolves.toBe(0);
    await expect(
      fs.readFile(path.join(cwd, "words.json"), "utf8"),
    ).resolves.toBe(JSON.stringify(SHELL_WORDS));
  });
});

const cancel = (
  close: () => boolean,
  signal: "SIGINT" | "SIGTERM",
  count: number,
): void => {
  for (const listener of process.listeners(signal).slice(count)) {
    Reflect.apply(listener, undefined, [signal]);
    Reflect.apply(listener, undefined, ["another"]);
  }
  close();
};

describe("an interruption sent only to the command line", () => {
  it.each([
    ["SIGINT", "win32"],
    ["SIGTERM", "linux"],
  ] as const)(
    "refuses success after %s and restores the listeners",
    async (signal, system) => {
      expect.hasAssertions();

      const child = new childProcess.ChildProcess();
      const stopped = vi
        .spyOn(await import("./interrupt.js"), "stopBuild")
        .mockResolvedValue();
      const before = process.listeners(signal);
      vi.spyOn(childProcess, "spawn").mockReturnValue(child);
      const cancelled = runnerFor(system)(
        scriptOf(await makeTempDir(), ""),
        env,
      );
      cancel(() => child.emit("close", 0), signal, before.length);

      await expect(cancelled).resolves.toBe(signal);
      expect(process.listeners(signal)).toStrictEqual(before);
      expect(stopped).toHaveBeenCalledExactlyOnceWith(
        child,
        system === "win32",
      );
    },
  );
});

describe("workers surviving the end of their command", () => {
  it.each([
    ["linux", [false]],
    ["win32", []],
  ] as const)(
    "reaps a POSIX group, without targeting a departed Windows PID (%s)",
    async (system, expected) => {
      expect.hasAssertions();

      const child = new childProcess.ChildProcess();
      const stopped = vi
        .spyOn(await import("./interrupt.js"), "stopBuild")
        .mockResolvedValue();
      vi.spyOn(childProcess, "spawn").mockReturnValue(child);
      const complete = runnerFor(system)(
        scriptOf(await makeTempDir(), ""),
        env,
      );
      child.emit("close", EXIT_CODE);

      await expect(complete).resolves.toBe(EXIT_CODE);
      expect(stopped.mock.calls).toStrictEqual(
        expected.map((windows) => [child, windows]),
      );
    },
  );
});
