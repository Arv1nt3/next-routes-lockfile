import { failureFileOf, otherBuildsFileOf } from "../shared/environment.js";
import type { BuildContext } from "./read-build.js";
import { classifyRoutes } from "../core/classify.js";
import { failureOf } from "../shared/errors.js";
import fs from "node:fs/promises";
import { inspect } from "node:util";
import { partialBuildOf } from "./build-scope.js";
import { pathBytes } from "../shared/physical-path.js";
import { publish } from "../shared/build-identity.js";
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

// Compares real paths, so a symlink or a different spelling of the same
// folder still counts as that folder. The system spells a real path as the
// folder is named, so two folders whose names differ only in case, as a folder
// of Windows that tells case apart may hold, stay two. Compare the bytes
// before any invalid UTF-8 could become the same replacement character.
const isSameDirectory = async (
  one: string,
  other: string,
): Promise<boolean> => {
  const [first, second] = await Promise.all([
    pathBytes(one, "realpath"),
    pathBytes(other, "realpath"),
  ]);
  return first.equals(second);
};

const writeRoutes = async (
  context: BuildContext,
  snapshotFile: string,
): Promise<void> => {
  const { buildId, distDir } = context;
  const build = await readBuild(context);
  const routes = classifyRoutes(build);
  await publish(snapshotFile, {
    buildId,
    distDir,
    fingerprint: build.fingerprint,
    lockfile: serializeLockfile(routes),
    shells: build.shells.map(({ file }) => file),
  });
};

// A static export or a partial build must never look like deleted routes.
const writeSnapshot = async (
  context: BuildContext,
  recording: Recording,
): Promise<void> => {
  const { snapshotFile } = recording;
  if (context.config.output === "export") {
    await publish(snapshotFile, { exported: true });
    return;
  }
  const partial = partialBuildOf(recording.command);
  if (partial !== undefined) {
    await publish(snapshotFile, { partial });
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
    // Failing to list a different app cannot invalidate the requested one.
    await (asked
      ? writeSnapshot(context, recording)
      : failureOf(async () => {
          await noteOtherBuild(context, recording);
        }));
  });
  if (failure !== undefined) {
    const detail = inspect(failure);
    const failed = await failureOf(async () => {
      await publish(snapshotFile, { failure: detail });
    });
    if (failed !== undefined) {
      await failureOf(async () => {
        await fs.writeFile(failureFileOf(snapshotFile), detail);
      });
    }
  }
};

export { recordRoutes };
export type { Recording };
