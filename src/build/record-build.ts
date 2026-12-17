import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  COMMENT_TOKEN_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  buildEnvironment,
  recorderPath,
  settingOf,
} from "../shared/environment.js";
import type { BuildExit, RunBuild } from "./run-build.js";
import { buildFailed, notStarted } from "./build-failures.js";
import { readRecording, toRecording } from "./read-recording.js";
import type { Attempt } from "./attempt.js";
import type { BuildPlan } from "./plan-build.js";
import type { Environment } from "../shared/environment.js";
import type { Recording } from "./read-recording.js";
import path from "node:path";
import { platform } from "node:process";
import { withScratchDir } from "./scratch-dir.js";

/** What a build runs with. */
interface BuildSession {
  readonly build: RunBuild;
  readonly environment: Environment;
  /** Absolute path of the app whose routes are recorded. */
  readonly projectDir: string;
}

// How a build ended, or the error that kept it from starting.
type BuildEnd = BuildExit | { readonly error: unknown };

const PASSED: BuildExit = 0;

const SNAPSHOT_NAME = "routes.lock";

// An adapter that was already set with `NEXT_ADAPTER_PATH` keeps running: the
// adapter of next-routes-lockfile loads it and hands every hook on to it.
//
// A build command may run this command once more. That run starts inside the
// build of the first one, where `NEXT_ADAPTER_PATH` names the adapter of
// next-routes-lockfile and the adapter of the project is already put aside.
// It stays the one to wrap.
const innerAdapterOf = (environment: Environment): string | undefined =>
  settingOf(environment, SNAPSHOT_FILE_VARIABLE) === undefined
    ? settingOf(environment, ADAPTER_PATH_VARIABLE)
    : settingOf(environment, INNER_ADAPTER_VARIABLE);

// What the build is started with: the environment of this command, and what
// the adapter needs to record the app.
const environmentOf = (
  session: BuildSession,
  snapshotFile: string,
): Environment => {
  const inherited = buildEnvironment(session.environment, platform);
  return {
    ...inherited,
    [ADAPTER_PATH_VARIABLE]: recorderPath(ADAPTER_PATH),
    [BINDINGS_VARIABLE]: undefined,
    // The token for the comment is not handed on. A build runs the code of
    // many packages, and none of them has a use for it.
    [COMMENT_TOKEN_VARIABLE]: undefined,
    [INNER_ADAPTER_VARIABLE]: innerAdapterOf(inherited),
    NEXT_ROUTES_LOCKFILE_ACTION: undefined,
    NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: undefined,
    [PROJECT_DIR_VARIABLE]: session.projectDir,
    [SNAPSHOT_FILE_VARIABLE]: snapshotFile,
  };
};

const buildEndOf = async (
  session: BuildSession,
  plan: BuildPlan,
  snapshotFile: string,
): Promise<BuildEnd> => {
  try {
    return await session.build(
      plan.command,
      environmentOf(session, snapshotFile),
    );
  } catch (error) {
    return { error };
  }
};

/**
 * Runs a build with the adapter attached and reads the routes it recorded.
 * @param plan - The process that builds the app, and what is known about
 *   the Next.js that builds it.
 * @param session - What the build runs with.
 * @returns The routes of the build, or why there are none.
 */
const recordBuild = async (
  plan: BuildPlan,
  session: BuildSession,
): Promise<Attempt<Recording>> => {
  const text = await withScratchDir(async (scratchDir) => {
    const snapshotFile = path.join(scratchDir, SNAPSHOT_NAME);
    const end = await buildEndOf(session, plan, snapshotFile);
    if (end === PASSED) {
      return readRecording(snapshotFile, {
        cwd: plan.command.cwd,
        projectDir: session.projectDir,
      });
    }
    return typeof end === "object"
      ? notStarted<string>(plan, end.error)
      : buildFailed<string>(plan, end);
  });
  return text.ok ? toRecording(text.value) : text;
};

export { recordBuild };
