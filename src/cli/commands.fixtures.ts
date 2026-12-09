import type { RunRequest } from "./args.js";
import type { Target } from "./target.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import { targetOf } from "./target.js";

const REQUEST: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};

/**
 * The target of a command line run in a folder.
 * @param cwd - The folder.
 * @returns Its target.
 */
const targetIn = (cwd: string): Target =>
  targetOf(REQUEST, { cwd, environment: {}, platform: "linux" });

/**
 * A target in a fresh folder.
 * @param lockedText - The text of its lockfile; none when not given.
 * @returns The target.
 */
const makeTarget = async (lockedText?: string): Promise<Target> => {
  const target = targetIn(await makeTempDir());
  if (lockedText !== undefined) {
    await fs.writeFile(target.file, lockedText);
  }
  return target;
};

/**
 * A target whose lockfile is a folder, which no system reads as a file.
 * @returns The target.
 */
const makeTargetWithFolder = async (): Promise<Target> => {
  const target = await makeTarget();
  await fs.mkdir(target.file);
  return target;
};

export { makeTarget, makeTargetWithFolder, targetIn };
