import {
  failureFileOf,
  otherBuildsFileOf,
  partialBuildFileOf,
  recordedBuildFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import type { BuildContext } from "./read-build.js";
import { classifyRoutes } from "../core/classify.js";
import { failureOf } from "../shared/errors.js";
import fs from "node:fs/promises";
import { inspect } from "node:util";
import { partialBuildOf } from "./build-scope.js";
import { readBuild } from "./read-build.js";
import { serializeLockfile } from "../core/lockfile.js";

/** Where the command line wants the routes of which app. */
interface Recording {
  /**
   * The command line of the process that builds the app, as `process.argv`
   * holds it. The options of `next build` are in it.
   */
  readonly command: readonly string[];
  /** The app the command line asked about. */
  readonly projectDir: string;
  /** The file to write the routes to, as lockfile text. */
  readonly snapshotFile: string;
}

// What a build of the app ended in: its routes, a note that it is a static
// export or built only part of the app, or why its routes could not be
// recorded. Each is a file of its own beside the snapshot, and so is the
// note of the build that the snapshot comes from.
const outcomeFilesOf = (snapshotFile: string): string[] => [
  snapshotFile,
  failureFileOf(snapshotFile),
  partialBuildFileOf(snapshotFile),
  recordedBuildFileOf(snapshotFile),
  staticExportFileOf(snapshotFile),
];

// A build command may build the app more than once, and the last build
// decides: its outcome takes the place of every earlier one.
const writeOutcome = async (
  snapshotFile: string,
  file: string,
  text: string,
): Promise<void> => {
  await Promise.all(
    outcomeFilesOf(snapshotFile).map(async (earlier) => {
      await fs.rm(earlier, { force: true });
    }),
  );
  await fs.writeFile(file, text);
};

// Compares real paths, so a symlink or a different spelling of the same
// folder still counts as that folder. The system spells a real path as the
// folder is named, so two folders whose names differ only in case, as a folder
// of Windows that tells case apart may hold, stay two.
const isSameDirectory = async (
  one: string,
  other: string,
): Promise<boolean> => {
  const [first, second] = await Promise.all([
    fs.realpath(one),
    fs.realpath(other),
  ]);
  return first === second;
};

// Writes the routes of a build of the whole app, and notes which build they
// come from. A later build in the same folder that is not recorded leaves
// another ID there, which the command line can then tell. A folder may have
// a line break in its name, so the note is JSON.
const writeRoutes = async (
  context: BuildContext,
  snapshotFile: string,
): Promise<void> => {
  const routes = classifyRoutes(await readBuild(context));
  await writeOutcome(snapshotFile, snapshotFile, serializeLockfile(routes));
  const { buildId, distDir } = context;
  await fs.writeFile(
    recordedBuildFileOf(snapshotFile),
    JSON.stringify({ buildId, distDir }),
  );
};

// A static export lists its pages as files of its own folder, and no route
// that a lockfile can hold. Only a note says so: a snapshot without routes
// would read as an app that has none left. The same goes for a build of part
// of the app, whose missing routes would read as removed.
const writeSnapshot = async (
  context: BuildContext,
  recording: Recording,
): Promise<void> => {
  const { snapshotFile } = recording;
  if (context.config.output === "export") {
    await writeOutcome(snapshotFile, staticExportFileOf(snapshotFile), "");
    return;
  }
  const partial = partialBuildOf(recording.command);
  if (partial !== undefined) {
    await writeOutcome(snapshotFile, partialBuildFileOf(snapshotFile), partial);
    return;
  }
  await writeRoutes(context, snapshotFile);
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
      await writeOutcome(
        snapshotFile,
        failureFileOf(snapshotFile),
        inspect(failure),
      );
    });
  }
};

export { recordRoutes };
export type { Recording };
