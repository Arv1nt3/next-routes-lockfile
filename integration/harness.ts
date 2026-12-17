import { WINDOWS, watchChild } from "./lifetime.ts";
import { expect } from "vitest";
import { isDeepStrictEqual } from "node:util";
import { once } from "node:events";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

/** What a run of the built command line left behind. */
interface Run {
  /** The exit code, or null when a signal ended the run. */
  readonly code: unknown;
  readonly signal: unknown;
  readonly stderr: string;
  readonly stdout: string;
}

interface RunOptions {
  /** Where the command is run from. Defaults to the root of the repository. */
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string>>;
}

const REPOSITORY: string = path.join(import.meta.dirname, "..");
const BIN: string = path.join(REPOSITORY, "dist", "bin.js");

/**
 * Gives the folder of a fixture app.
 * @param name - Name of the folder under `fixtures`.
 * @returns Its absolute path.
 */
const fixtureDir = (name: string): string =>
  path.join(REPOSITORY, "fixtures", name);

// The tests must see what the command does by itself, wherever they run.
// Inside GitHub Actions it would otherwise annotate the job that runs them,
// and a colour setting of the host would change the text it prints.
const HOST_SETTING =
  /^(?:GITHUB_|NEXT_ROUTES_LOCKFILE_|(?:FIXTURE_CONFIG|FIXTURE_TRACE|NEXT_ADAPTER_PATH|FORCE_COLOR|NO_COLOR|NPM_CONFIG_USER_AGENT)$)/iu;

const environmentOf = (options: RunOptions): NodeJS.ProcessEnv => {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!HOST_SETTING.test(key)) {
      clean[key] = value;
    }
  }
  return { ...clean, NEXT_TELEMETRY_DISABLED: "1", ...options.environment };
};

/**
 * Runs Node.js to its end.
 * @param words - Its arguments.
 * @param options - Where it runs and with which extra environment variables.
 * @returns Its exit code and everything it printed.
 */
const runNode = async (
  words: readonly string[],
  options: RunOptions = {},
): Promise<Run> => {
  const child = spawn(process.execPath, words, {
    cwd: options.cwd ?? REPOSITORY,
    detached: !WINDOWS,
    env: environmentOf(options),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const close: Promise<readonly unknown[]> = once(child, "close");
  if (child.pid !== undefined) {
    watchChild(child.pid, async () => {
      await close;
    });
  }
  const [[code, signal], stdout, stderr] = await Promise.all([
    close,
    text(child.stdout),
    text(child.stderr),
  ]);
  return { code, signal, stderr, stdout };
};

const diagnosticOf = (run: Run): string =>
  `exit ${String(run.code)}, signal ${String(run.signal)}\n${run.stderr}`;

/**
 * Runs the built command line to its end.
 * @param words - Its arguments.
 * @param options - Where it runs and with which extra environment variables.
 * @returns Its exit code and everything it printed.
 */
const runCli = async (
  words: readonly string[],
  options?: RunOptions,
): Promise<Run> => {
  const run = await runNode([BIN, ...words], options);
  if (typeof run.code !== "number") {
    throw new TypeError(`The CLI was interrupted: ${diagnosticOf(run)}`);
  }
  return run;
};

const readReport = (run: Run): unknown => {
  try {
    return JSON.parse(run.stdout);
  } catch (error) {
    throw new Error(
      `Invalid CLI output (${diagnosticOf(run)}):\n${run.stdout}`,
      {
        cause: error,
      },
    );
  }
};

/** How a run ended, and the report it printed. */
interface Outcome {
  readonly code: unknown;
  readonly stdout: string;
}

/**
 * Compares what a test reads of a run with what it expects. When they differ,
 * the failure shows what the run printed on stderr as well, which is where a
 * build says why it failed.
 * @param run - A finished run.
 * @param said - What the test reads of it.
 * @param expected - What the test expects to read.
 */
const expectRun = <Said extends object>(
  run: Run,
  said: Said,
  expected: Said,
): void => {
  const stderr = isDeepStrictEqual(said, expected) ? "" : diagnosticOf(run);

  expect({ ...said, stderr }).toStrictEqual({ ...expected, stderr: "" });
};

/**
 * Checks the exit code and the report of a run together, and shows its stderr
 * when either differs.
 * @param run - A finished run.
 * @param expected - How it should have ended.
 */
const expectOutcome = (run: Run, expected: Outcome): void => {
  expectRun(run, { code: run.code, stdout: run.stdout }, expected);
};

// Next.js 16.3.0 to 16.3.4 cannot finish a build that has both an adapter and
// `output: "standalone"`. The same build passes without the adapter.
const BROKEN_STANDALONE = /^16\.3\.[0-4]$/u;

/**
 * Says whether a release of Next.js stops every standalone build that has an
 * adapter, which the command then names as a failure of Next.js.
 * @param version - A version of Next.js, such as `16.4.6`.
 * @returns Whether it is one of 16.3.0 to 16.3.4.
 */
const breaksStandaloneBuilds = (version: string): boolean =>
  BROKEN_STANDALONE.test(version);

/**
 * Asks which Next.js the fixtures are built with. CI builds them with every
 * release since the oldest supported one, and a few of those have failures of
 * their own.
 * @returns Its version, such as `16.4.6`.
 * @throws {Error} When Node.js cannot read it, with what Node.js printed.
 */
const nextVersion = async (): Promise<string> => {
  const run = await runNode([
    "--print",
    "require('next/package.json').version",
  ]);
  if (run.code !== 0) {
    throw new Error(
      `Could not read the version of Next.js:\n${diagnosticOf(run)}`,
    );
  }
  return run.stdout.trim();
};

export {
  REPOSITORY,
  breaksStandaloneBuilds,
  diagnosticOf,
  expectOutcome,
  expectRun,
  fixtureDir,
  nextVersion,
  readReport,
  runCli,
  runNode,
};
export type { Run };
