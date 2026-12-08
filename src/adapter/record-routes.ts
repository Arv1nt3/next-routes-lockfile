import type { BuildOutputs } from "../core/build-result.js";
import { classifyRoutes } from "../core/classify.js";
import { failureFileOf } from "../shared/environment.js";
import fs from "node:fs/promises";
import { inspect } from "node:util";
import path from "node:path";
import { readRevalidateTimes } from "./prerender-manifest.js";
import { serializeLockfile } from "../core/lockfile.js";

/** What Next.js hands to `onBuildComplete`, as far as the lockfile needs it. */
interface BuildContext {
  readonly config: {
    readonly basePath?: string | undefined;
    readonly i18n?: { readonly locales: readonly string[] } | null | undefined;
  };
  /** Absolute path of the build directory. */
  readonly distDir: string;
  readonly outputs: BuildOutputs;
  /** Absolute path of the app that was built. */
  readonly projectDir: string;
}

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

const snapshotOf = async (context: BuildContext): Promise<string> =>
  serializeLockfile(
    classifyRoutes({
      basePath: context.config.basePath ?? "",
      distDir: context.distDir,
      locales: context.config.i18n?.locales ?? [],
      outputs: context.outputs,
      revalidateTimes: await readRevalidateTimes(context.distDir),
    }),
  );

// Runs a step and returns what it threw, or undefined when it ran through.
const failureOf = async (step: () => Promise<void>): Promise<unknown> => {
  try {
    await step();
  } catch (error) {
    return error;
  }
  return undefined;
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
  const failure = await failureOf(async () => {
    if (await isSameDirectory(context.projectDir, recording.projectDir)) {
      await fs.writeFile(recording.snapshotFile, await snapshotOf(context));
    }
  });
  if (failure !== undefined) {
    await failureOf(async () => {
      await fs.writeFile(
        failureFileOf(recording.snapshotFile),
        inspect(failure),
      );
    });
  }
};

export { recordRoutes };
export type { BuildContext, Recording };
