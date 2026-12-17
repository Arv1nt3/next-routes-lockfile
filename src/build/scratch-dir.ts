import { failed, succeeded } from "./attempt.js";
import { failureOf, messageOf } from "../shared/errors.js";
import type { Attempt } from "./attempt.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { visibly } from "../report/quoting.js";

const PREFIX = "next-routes-lockfile-";

// A virus scanner or an indexer may hold a new file open for a moment, which
// on Windows keeps its folder from being removed.
const REMOVAL_RETRIES = 3;

const NO_FOLDER_DETAIL =
  "The build writes its routes there for this command to read. Point TMPDIR (TEMP on Windows) at a folder that this user can write to, then run this again.";

const makeScratchDir = async (): Promise<Attempt<string>> => {
  const parent = os.tmpdir();
  try {
    return succeeded(await fs.mkdtemp(path.resolve(parent, PREFIX)));
  } catch (error) {
    return failed(
      `Cannot create a temporary folder in ${visibly(parent)}: ${visibly(messageOf(error))}.`,
      NO_FOLDER_DETAIL,
    );
  }
};

/**
 * Runs a step with a folder of its own in the temporary folder of the
 * system, and removes that folder when the step is over.
 *
 * A folder that cannot be removed stays behind: what the step found matters
 * more than a few small files that the system clears away in time.
 * @param use - The step, which gets the absolute path of the folder.
 * @returns What the step gives, or why there is no folder to give it.
 */
const withScratchDir = async <Value>(
  use: (directory: string) => Promise<Attempt<Value>>,
): Promise<Attempt<Value>> => {
  const scratch = await makeScratchDir();
  if (!scratch.ok) {
    return scratch;
  }
  try {
    return await use(scratch.value);
  } finally {
    await failureOf(async () => {
      await fs.rm(scratch.value, {
        force: true,
        maxRetries: REMOVAL_RETRIES,
        recursive: true,
      });
    });
  }
};

export { withScratchDir };
