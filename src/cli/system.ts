import type { Environment } from "../shared/environment.js";
import type { RunBuild } from "../build/run-build.js";

/** Somewhere text can be written to, such as an output stream of the process. */
interface Output {
  readonly write: (text: string) => unknown;
}

/** Everything the command line touches outside itself. */
interface System {
  readonly build: RunBuild;
  /** The folder the command line was run in. */
  readonly cwd: string;
  readonly environment: Environment;
  readonly stderr: Output;
  readonly stdout: Output;
}

export type { Output, System };
