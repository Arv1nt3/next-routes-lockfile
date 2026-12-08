import type { Environment } from "../shared/environment.js";

/** How one package manager runs the command of an installed package. */
interface Runner {
  /** What to put in front of the name of the command. */
  readonly command: string;
  /** The name that the package manager gives itself. */
  readonly manager: string;
}

const RUNNERS: readonly Runner[] = [
  { command: "bunx", manager: "bun" },
  { command: "pnpm exec", manager: "pnpm" },
  { command: "yarn", manager: "yarn" },
];
const NPM_RUNNER = "npx";

/**
 * Tells how the person who ran this command would run it again.
 *
 * A package manager names itself in `npm_config_user_agent` for everything it
 * starts, for example `pnpm/9.12.0 npm/? node/v22.11.0 linux x64`. Without
 * that, the command was started some other way and `npx` is the best guess.
 * @param environment - The environment variables of the run.
 * @returns What to put in front of `next-routes-lockfile`.
 */
const runnerOf = (environment: Environment): string => {
  const agent = environment["npm_config_user_agent"];
  const runner = RUNNERS.find(
    ({ manager }) => agent?.startsWith(`${manager}/`) === true,
  );
  return runner?.command ?? NPM_RUNNER;
};

export { runnerOf };
