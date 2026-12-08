import type { Environment } from "../shared/environment.js";

// How each package manager runs the command of an installed package.
const RUNNERS: ReadonlyMap<string, string> = new Map([
  ["bun", "bunx"],
  ["pnpm", "pnpm exec"],
  ["yarn", "yarn"],
]);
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
  const [name = ""] = (environment["npm_config_user_agent"] ?? "").split("/");
  return RUNNERS.get(name) ?? NPM_RUNNER;
};

export { runnerOf };
