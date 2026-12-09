import {
  failureFileOf,
  otherBuildsFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import type { BuildContext } from "./read-build.js";
import { classifyRoutes } from "../core/classify.js";
import { failureOf } from "../shared/errors.js";
import fs from "node:fs/promises";
import { inspect } from "node:util";
import path from "node:path";
import { readBuild } from "./read-build.js";
import { serializeLockfile } from "../core/lockfile.js";

/** Where the command line wants the routes of which app. */
interface Recording {
  /** The app the command line asked about. */
  readonly projectDir: string;
  /** The file to write the routes to, as lockfile text. */
  readonly snapshotFile: string;
}

// Compares real paths, so a symlink or a different spelling of the same
// folder still counts as that folder.
const isSameDirectory = async (
  one: string,
  other: string,
): Promise<boolean> => {
  const [first, second] = await Promise.all([
    fs.realpath(one),
    fs.realpath(other),
  ]);
  return path.relative(first, second) === "";
};

// A static export lists its pages as files of its own folder, and no route
// that a lockfile can hold. Only a note says so: a snapshot without routes
// would read as an app that has none left.
const writeSnapshot = async (
  context: BuildContext,
  recording: Recording,
): Promise<void> => {
  const { snapshotFile } = recording;
  if (context.config.output === "export") {
    await fs.writeFile(staticExportFileOf(snapshotFile), "");
    return;
  }
  const routes = classifyRoutes(await readBuild(context));
  await fs.writeFile(snapshotFile, serializeLockfile(routes));
};

// A build of another app leaves its folder beside the snapshot. When the app
// that was asked about is never built, the command line can then say which
// one was. Builds that run side by side each add a line of their own, which
// holds the folder as a JSON string: a folder may have a line break in its
// name.
const noteOtherBuild = async (
  context: BuildContext,
  recording: Recording,
): Promise<void> => {
  await fs.appendFile(
    otherBuildsFileOf(recording.snapshotFile),
    `${JSON.stringify(context.projectDir)}\n`,
  );
};

/**
 * Writes the routes of a build where the command line reads them. One build
 * command may build several apps, and only the app the command line asked
 * about is recorded.
 *
 * Never fails: the app built fine, and a problem with recording its routes is
 * for the command line to report afterwards, so it goes to a file beside the
 * snapshot.
 * @param context - What Next.js reports about the build.
 * @param recording - Which app to record, and where.
 */
const recordRoutes = async (
  context: BuildContext,
  recording: Recording,
): Promise<void> => {
  const { projectDir, snapshotFile } = recording;
  const failure = await failureOf(async () => {
    const asked = await isSameDirectory(context.projectDir, projectDir);
    await (asked
      ? writeSnapshot(context, recording)
      : noteOtherBuild(context, recording));
  });
  if (failure !== undefined) {
    await failureOf(async () => {
      await fs.writeFile(failureFileOf(snapshotFile), inspect(failure));
    });
  }
};

export { recordRoutes };
export type { Recording };
