import {
  failureFileOf,
  partialBuildFileOf,
  recordedBuildFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import {
  laterBuild,
  partialBuild,
  recordingBug,
  staticExport,
} from "./build-failures.js";
import type { Asked } from "./not-reported.js";
import type { Attempt } from "./attempt.js";
import type { Route } from "../core/lockfile.js";
import { isRecord } from "../shared/guards.js";
import { notReported } from "./not-reported.js";
import { parseLockfile } from "../core/lockfile.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";
import { succeeded } from "./attempt.js";

/** The routes of a finished build. */
interface Recording {
  readonly routes: readonly Route[];
}

// The file in which Next.js keeps the ID of the build in its build directory.
const BUILD_ID_FILE = "BUILD_ID";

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

// The build directory, when it now holds another build than the one whose
// routes were recorded. A build command that builds the app again, with an
// adapter of its own or from a cache, leaves the earlier routes behind. The
// adapter writes the note right after the routes, so only a build stopped
// between the two leaves none; then, as when the build directory or its ID
// is gone, nothing can be told.
const replacedBuildOf = async (
  snapshotFile: string,
): Promise<string | undefined> => {
  const text = await readTextIfPresent(recordedBuildFileOf(snapshotFile));
  const note: unknown = text === undefined ? undefined : JSON.parse(text);
  if (!isRecord(note)) {
    return undefined;
  }
  const { buildId, distDir } = note;
  if (typeof buildId !== "string" || typeof distDir !== "string") {
    return undefined;
  }
  const current = await readTextIfPresent(path.join(distDir, BUILD_ID_FILE));
  return current === undefined || current === buildId ? undefined : distDir;
};

/**
 * Reads what a build that passed left for this command: its routes, or the
 * note that says why there are none.
 * @param snapshotFile - The file the routes were to be written to.
 * @param asked - The app this command asked about, and where it ran.
 * @returns The routes of the build, or why there are none.
 */
const readRecording = async (
  snapshotFile: string,
  asked: Asked,
): Promise<Attempt<Recording>> => {
  const note = await noteOf(snapshotFile);
  if (note !== undefined) {
    return note;
  }
  const text = await readTextIfPresent(snapshotFile);
  if (text === undefined) {
    return notReported(snapshotFile, asked);
  }
  const replaced = await replacedBuildOf(snapshotFile);
  return replaced === undefined ? toRecording(text) : laterBuild(replaced);
};

export { readRecording };
export type { Recording };
