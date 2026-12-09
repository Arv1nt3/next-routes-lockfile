import type { CallGitHub } from "../report/github-api.js";
import type { Environment } from "../shared/environment.js";
import type { Failure } from "../report/report.js";
import type { Paint } from "../report/render.js";
import type { RunBuild } from "../build/run-build.js";

/** Somewhere text can be written to, such as an output stream of the process. */
interface Output {
  /** Colours text for this output, if it is a terminal that shows colours. */
  readonly paint: Paint;
  readonly write: (text: string) => unknown;
}

/** Everything the command line touches outside itself. */
interface System {
  readonly build: RunBuild;
  /** The folder the command line was run in. */
  readonly cwd: string;
  readonly environment: Environment;
  /** Sends a request to the GitHub API, for a comment on a pull request. */
  readonly github: CallGitHub;
  /** The platform the command line runs on, as `process.platform` names it. */
  readonly platform: string;
  readonly stderr: Output;
  readonly stdout: Output;
}

/**
 * The system as the command line finds it when it starts. Its folder can be
 * unknown: a shell stays in a folder that another program deleted.
 */
interface StartingSystem extends Omit<System, "cwd"> {
  /** The folder the command line was run in, or why it is not known. */
  readonly cwd: string | Failure;
}

export type { Output, StartingSystem, System };
