import type { BuildCommand, BuildExit, RunBuild } from "../build/run-build.js";
import type { Output, System } from "./system.js";
import type { Environment } from "../shared/environment.js";
import { fakeGitHub } from "../report/comment.fixtures.js";

// A stand-in for where the command line runs. What it built and printed can
// be looked at afterwards.

// What a stand-in build was asked to do.
interface BuildCall {
  readonly command: BuildCommand;
  readonly environment: Environment;
}

// An output stream that keeps what was written to it.
interface Sink {
  readonly output: Output;
  readonly text: () => string;
}

// A system whose output and builds can be looked at afterwards.
interface RecordedSystem {
  readonly builds: readonly BuildCall[];
  /** The comments on the pull request of its stand-in for GitHub. */
  readonly comments: () => readonly string[];
  readonly errors: () => string;
  readonly output: () => string;
  readonly system: System;
}

const makeSink = (): Sink => {
  const chunks: string[] = [];
  return {
    output: {
      // Shows no colours, as a pipe or a file would.
      paint: (text): string => text,
      write: (text): void => {
        chunks.push(text);
      },
    },
    text: (): string => chunks.join(""),
  };
};

// Wraps a build in a system that remembers what was built and printed.
const recordSystem = (
  cwd: string,
  build: RunBuild,
  environment: Environment = {},
): RecordedSystem => {
  const builds: BuildCall[] = [];
  const errors = makeSink();
  const output = makeSink();
  const github = fakeGitHub();
  return {
    builds,
    comments: github.bodies,
    errors: errors.text,
    output: output.text,
    system: {
      build: async (command, buildEnvironment): Promise<BuildExit> => {
        builds.push({ command, environment: buildEnvironment });
        const exit = await build(command, buildEnvironment);
        return exit;
      },
      cwd,
      environment,
      github: github.call,
      platform: "linux",
      stderr: errors.output,
      stdout: output.output,
    },
  };
};

export { recordSystem };
export type { RecordedSystem };
