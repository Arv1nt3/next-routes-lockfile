import type { BuildCommand, RunBuild } from "./run-build.js";
import type { Attempt } from "./attempt.js";
import type { Environment } from "../shared/environment.js";
import type { Recording } from "./read-recording.js";
import path from "node:path";
import { recordBuild } from "./record-build.js";

// A stand-in for one run of `recordBuild`: an app, the command that builds
// it, and a build that a test supplies.

/** What a run gave, and what its build was started with. */
interface Recorded {
  readonly attempt: Attempt<Recording>;
  readonly seen: Environment;
}

const PROJECT_DIR: string = path.resolve("work", "app");
const COMMAND: BuildCommand = {
  arguments: [],
  cwd: PROJECT_DIR,
  file: "next build",
  shell: true,
  text: "next build",
};

// Runs `recordBuild` with a stand-in build and gives back what that build saw.
const record = async (
  build: RunBuild,
  environment: Environment = {},
  knownFailure?: string,
): Promise<Recorded> => {
  let seen: Environment = {};
  const plan = { command: COMMAND, knownFailure };
  const attempt = await recordBuild(plan, {
    build: async (command, buildEnvironment) => {
      seen = buildEnvironment;
      const succeeded = await build(command, buildEnvironment);
      return succeeded;
    },
    environment,
    projectDir: PROJECT_DIR,
  });
  return { attempt, seen };
};

export { PROJECT_DIR, record };
