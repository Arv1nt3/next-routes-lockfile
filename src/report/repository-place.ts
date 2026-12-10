import type { Place } from "./markdown.js";
import type { System } from "../cli/system.js";
import fs from "node:fs/promises";
import path from "node:path";
import { settingOf } from "../shared/environment.js";
import { toPosix } from "../shared/files.js";

// What Git keeps in the top folder of a repository: a folder in a clone, a
// file in a worktree or a submodule.
const GIT_ENTRY = ".git";

// A path as the file system spells it: through every link, and on Windows
// with the case of each folder as it is on disk, so that two spellings of
// one folder give one path. A path that is not there stays as it was given,
// as a report can be about a folder that does not exist.
const realPathOf = async (given: string): Promise<string> => {
  try {
    return await fs.realpath(given);
  } catch {
    return given;
  }
};

// Whether a folder holds the entry that Git keeps at the top of a
// repository.
const isRepositoryTop = async (folder: string): Promise<boolean> => {
  try {
    await fs.lstat(path.join(folder, GIT_ENTRY));
    return true;
  } catch {
    // An entry that cannot be looked at counts as none, as one that is not
    // there does: the search goes on above it.
  }
  return false;
};

// The top folder of the Git repository that holds a folder, found as Git
// finds it: the nearest folder with a `.git`, at the folder or above it. The
// search stops at the folder that bounds it, which is then the top, and so
// does a search that reaches the top of the file system without passing it.
const repositoryTopOf = async (
  folder: string,
  bound: string,
): Promise<string> => {
  if (path.relative(bound, folder) === "" || (await isRepositoryTop(folder))) {
    return folder;
  }
  const parent = path.dirname(folder);
  return parent === folder ? bound : repositoryTopOf(parent, bound);
};

/**
 * Gives the paths of a lockfile and of the folder the command ran in as
 * GitHub knows them: from the top of the repository that holds the lockfile.
 * In a job, a checkout may sit in a folder below the workspace, and the
 * command may run in a folder below that, or in the workspace above it. The
 * repository is looked for from the folder of the lockfile up to the
 * workspace of the job, or up to the folder the command ran in outside a
 * job, which is the top when no repository is found there. Each folder is
 * named as the file system spells it, so that `--dir app` and `--dir APP`
 * for the same folder on Windows name one lockfile, and one comment.
 * @param lockfile - Absolute path of the lockfile.
 * @param system - Where the command line runs.
 * @returns The paths inside the repository, with forward slashes.
 */
const repositoryPlaceOf = async (
  lockfile: string,
  system: Pick<System, "cwd" | "environment">,
): Promise<Place> => {
  const folder = await realPathOf(path.dirname(lockfile));
  const file = path.join(folder, path.basename(lockfile));
  const cwd = await realPathOf(system.cwd);
  const bound = await realPathOf(
    settingOf(system.environment, "GITHUB_WORKSPACE") ?? system.cwd,
  );
  const top = await repositoryTopOf(folder, bound);
  return {
    file: toPosix(path.relative(top, file)),
    folder: toPosix(path.relative(top, cwd)),
  };
};

export { repositoryPlaceOf };
