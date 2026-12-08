import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  COMMENT_TOKEN_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  settingOf,
} from "../shared/environment.js";
import { ISSUES_URL, quoteBlock } from "../report/render.js";
import { failed, succeeded } from "./attempt.js";
import type { Asked } from "./not-reported.js";
import type { Attempt } from "./attempt.js";
import type { BuildPlan } from "./plan-build.js";
import type { Environment } from "../shared/environment.js";
import type { Route } from "../core/lockfile.js";
import type { RunBuild } from "./run-build.js";
import { notReported } from "./not-reported.js";
import { parseLockfile } from "../core/lockfile.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";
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

const SNAPSHOT_NAME = "routes.lock";
const PARAGRAPH_BREAK = "\n\n";

// A failure inside the adapter is a defect of next-routes-lockfile, not something
// the user did, so the message asks for a report.
const recordingBug = (details: string): Attempt<Recording> =>
  failed(
    "next-routes-lockfile could not record the routes of this build.",
    `This is a bug. Please report it at ${ISSUES_URL} with these details:\n\n${quoteBlock(details.trimEnd())}`,
  );

const NO_ROUTES_DETAIL = `An app with \`output: "export"\` is the usual cause. All of its routes are
static, and Next.js already fails its build when one cannot be, so there is
nothing to lock.

If this app is not a static export, this is a bug. Please report it at
${ISSUES_URL}`;

// A build without routes is a build this tool cannot read. Saying so is better
// than a lockfile that records nothing.
const toRecording = (text: string): Attempt<Recording> => {
  const parsed = parseLockfile(text);
  if (!parsed.ok) {
    return recordingBug(
      `line ${String(parsed.problem.line)}: ${parsed.problem.reason}`,
    );
  }
  return parsed.routes.length === 0
    ? failed("The build reported no routes.", NO_ROUTES_DETAIL)
    : succeeded({ routes: parsed.routes });
};

const readRecording = async (
  snapshotFile: string,
  asked: Asked,
): Promise<Attempt<Recording>> => {
  const trouble = await readTextIfPresent(failureFileOf(snapshotFile));
  if (trouble !== undefined) {
    return recordingBug(trouble);
  }
  const text = await readTextIfPresent(snapshotFile);
  if (text === undefined) {
    return notReported(snapshotFile, asked);
  }
  return toRecording(text);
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

// The build printed why it failed. What it cannot say is that the same app
// builds without an adapter, which is the case for a failure the Next.js of
// the app is known for.
const buildFailed = (plan: BuildPlan): Attempt<Recording> =>
  failed(
    "The build failed, so its routes could not be recorded.",
    [
      `This command failed:\n\n${quoteBlock(plan.command.text)}\n\nFix the build and run this again.`,
      ...(plan.knownFailure === undefined ? [] : [plan.knownFailure]),
    ].join(PARAGRAPH_BREAK),
  );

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
  const { command } = plan;
  const recording = await withScratchDir(async (scratchDir) => {
    const snapshotFile = path.join(scratchDir, SNAPSHOT_NAME);
    const built = await session.build(
      command,
      environmentOf(session, snapshotFile),
    );
    if (!built) {
      return buildFailed(plan);
    }
    return readRecording(snapshotFile, {
      cwd: command.cwd,
      projectDir: session.projectDir,
    });
  });
  return recording;
};

export { recordBuild };
export type { Recording };
