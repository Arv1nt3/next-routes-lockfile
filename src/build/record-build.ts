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
import type { BuildCommand, RunBuild } from "./run-build.js";
import { ISSUES_URL, quoteBlock } from "../report/render.js";
import { failed, succeeded } from "./attempt.js";
import type { Attempt } from "./attempt.js";
import type { Environment } from "../shared/environment.js";
import type { Route } from "../core/lockfile.js";
import fs from "node:fs/promises";
import os from "node:os";
import { parseLockfile } from "../core/lockfile.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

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

const NOT_REPORTED_DETAIL = `The usual causes:
  - next.config sets \`adapterPath\`. Wrap the config with \`withRoutesLockfile\` from
    "next-routes-lockfile", which keeps your adapter working.
  - The build command did not run \`next build\` for this app, or a build cache
    (Turborepo, Nx) replayed an earlier build. Build the app without the cache.
  - The build tool does not pass environment variables on (Turborepo strict
    mode). Let NEXT_ADAPTER_PATH and NEXT_ROUTES_LOCKFILE_* through.`;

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
): Promise<Attempt<Recording>> => {
  const trouble = await readTextIfPresent(failureFileOf(snapshotFile));
  if (trouble !== undefined) {
    return recordingBug(trouble);
  }
  const text = await readTextIfPresent(snapshotFile);
  return text === undefined
    ? failed(
        "The build finished without reporting its routes.",
        NOT_REPORTED_DETAIL,
      )
    : toRecording(text);
};

/**
 * Runs a build with the adapter attached and reads the routes it recorded.
 * @param command - The process that builds the app.
 * @param session - What the build runs with.
 * @returns The routes of the build, or why there are none.
 */
const recordBuild = async (
  command: BuildCommand,
  session: BuildSession,
): Promise<Attempt<Recording>> => {
  const scratchDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "next-routes-lockfile-"),
  );
  const snapshotFile = path.join(scratchDir, "routes.lock");
  try {
    const built = await session.build(command, {
      ...session.environment,
      [ADAPTER_PATH_VARIABLE]: ADAPTER_PATH,
      // The token for the comment is not handed on. A build runs the code of
      // many packages, and none of them has a use for it.
      [COMMENT_TOKEN_VARIABLE]: undefined,
      // An adapter that was already set this way keeps running: the adapter
      // of next-routes-lockfile loads it and hands every hook on to it.
      [INNER_ADAPTER_VARIABLE]: settingOf(
        session.environment,
        ADAPTER_PATH_VARIABLE,
      ),
      [PROJECT_DIR_VARIABLE]: session.projectDir,
      [SNAPSHOT_FILE_VARIABLE]: snapshotFile,
    });
    return built
      ? await readRecording(snapshotFile)
      : failed(
          "The build failed, so its routes could not be recorded.",
          `This command failed:\n\n${quoteBlock(command.text)}\n\nFix the build and run this again.`,
        );
  } finally {
    await fs.rm(scratchDir, { force: true, recursive: true });
  }
};

export { recordBuild };
export type { Recording };
