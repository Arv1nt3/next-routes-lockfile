import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  COMMENT_TOKEN_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  partialBuildFileOf,
  settingOf,
  staticExportFileOf,
} from "../shared/environment.js";
import type { BuildExit, RunBuild } from "./run-build.js";
import {
  buildFailed,
  notStarted,
  partialBuild,
  recordingBug,
  staticExport,
} from "./build-failures.js";
import type { Asked } from "./not-reported.js";
import type { Attempt } from "./attempt.js";
import type { BuildPlan } from "./plan-build.js";
import type { Environment } from "../shared/environment.js";
import type { Route } from "../core/lockfile.js";
import { notReported } from "./not-reported.js";
import { parseLockfile } from "../core/lockfile.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";
import { succeeded } from "./attempt.js";
import { withScratchDir } from "./scratch-dir.js";

/** The routes of a finished build. */
interface Recording {
  readonly routes: readonly Route[];
}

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

// An app may have no routes left, such as one whose last page was removed.
// That is a set of routes like any other, and the lockfile decides whether it
// changed.
const toRecording = (text: string): Attempt<Recording> => {
  const parsed = parseLockfile(text);
  return parsed.ok
    ? succeeded({ routes: parsed.routes })
    : recordingBug(
        `line ${String(parsed.problem.line)}: ${parsed.problem.reason}`,
      );
};

// A note that the build wrote in place of its routes, if it wrote one: why
// they could not be recorded, or that the build has none that the lockfile
// holds.
const noteOf = async (
  snapshotFile: string,
): Promise<Attempt<Recording> | undefined> => {
  const trouble = await readTextIfPresent(failureFileOf(snapshotFile));
  if (trouble !== undefined) {
    return recordingBug(trouble);
  }
  const partial = await readTextIfPresent(partialBuildFileOf(snapshotFile));
  if (partial !== undefined) {
    return partialBuild(partial);
  }
  const exported = await readTextIfPresent(staticExportFileOf(snapshotFile));
  return exported === undefined ? undefined : staticExport();
};

const readRecording = async (
  snapshotFile: string,
  asked: Asked,
): Promise<Attempt<Recording>> => {
  const note = await noteOf(snapshotFile);
  if (note !== undefined) {
    return note;
  }
  const text = await readTextIfPresent(snapshotFile);
  return text === undefined
    ? notReported(snapshotFile, asked)
    : toRecording(text);
};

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
): Environment => ({
  ...session.environment,
  [ADAPTER_PATH_VARIABLE]: ADAPTER_PATH,
  // The token for the comment is not handed on. A build runs the code of
  // many packages, and none of them has a use for it.
  [COMMENT_TOKEN_VARIABLE]: undefined,
  [INNER_ADAPTER_VARIABLE]: innerAdapterOf(session.environment),
  [PROJECT_DIR_VARIABLE]: session.projectDir,
  [SNAPSHOT_FILE_VARIABLE]: snapshotFile,
});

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
  const recording = await withScratchDir(async (scratchDir) => {
    const snapshotFile = path.join(scratchDir, SNAPSHOT_NAME);
    const end = await buildEndOf(session, plan, snapshotFile);
    if (end === PASSED) {
      return readRecording(snapshotFile, {
        cwd: plan.command.cwd,
        projectDir: session.projectDir,
      });
    }
    return typeof end === "object"
      ? notStarted<Recording>(plan, end.error)
      : buildFailed<Recording>(plan, end);
  });
  return recording;
};

export { recordBuild };
export type { Recording };
