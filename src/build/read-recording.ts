import {
  laterBuild,
  partialBuild,
  recordingBug,
  staticExport,
} from "./build-failures.js";
import type { Asked } from "./not-reported.js";
import type { Attempt } from "./attempt.js";
import type { Route } from "../core/lockfile.js";
import { failureFileOf } from "../shared/environment.js";
import { isRecord } from "../shared/guards.js";
import { matchesBuild } from "../shared/build-identity.js";
import { notReported } from "./not-reported.js";
import { parseLockfile } from "../core/lockfile.js";
import { readUtf8IfPresent } from "../shared/files.js";
import { succeeded } from "./attempt.js";

/** The routes of a finished build. */
interface Recording {
  readonly routes: readonly Route[];
}

/**
 * Parses the verified recording once the scratch directory has been removed.
 * @param text - The lockfile text left by the matching build.
 * @returns Its routes, including an empty set for an app with no routes left.
 */
const toRecording = (text: string): Attempt<Recording> => {
  const parsed = parseLockfile(text);
  return parsed.ok
    ? succeeded({ routes: parsed.routes })
    : recordingBug(
        `line ${String(parsed.problem.line)}: ${parsed.problem.reason}`,
      );
};

const outcomeOf = (text: string): Readonly<Record<string, unknown>> => {
  try {
    const outcome: unknown = JSON.parse(text);
    return isRecord(outcome) ? outcome : {};
  } catch {
    return {};
  }
};

const fromSnapshot = async (text: string): Promise<Attempt<string>> => {
  const outcome = outcomeOf(text);
  const { failure, partial, exported, lockfile } = outcome;
  if (typeof failure === "string") {
    return recordingBug(failure);
  }
  if (typeof partial === "string") {
    return partialBuild(partial);
  }
  if (exported === true) {
    return staticExport();
  }
  return typeof lockfile === "string" && (await matchesBuild(outcome))
    ? succeeded(lockfile)
    : laterBuild();
};

/**
 * Reads what a build that passed left for this command: its routes, or the
 * note that says why there are none.
 * @param snapshotFile - The file the routes were to be written to.
 * @param asked - The app this command asked about, and where it ran.
 * @returns The verified lockfile text, or why it cannot be used.
 */
const readRecording = async (
  snapshotFile: string,
  asked: Asked,
): Promise<Attempt<string>> => {
  const trouble = await readUtf8IfPresent(failureFileOf(snapshotFile));
  if (trouble !== undefined) {
    return recordingBug(trouble);
  }
  const text = await readUtf8IfPresent(snapshotFile);
  return text === undefined
    ? notReported(snapshotFile, asked)
    : fromSnapshot(text);
};

export { readRecording, toRecording };
export type { Recording };
