import { realPathOf, toPosix } from "../shared/files.js";
import type { Place } from "./markdown.js";
import type { System } from "../cli/system.js";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { outsideCheckout } from "./render.js";
import path from "node:path";
import { settingOf } from "../shared/environment.js";

// What Git keeps in the top folder of a repository: a folder in a clone, a
// file in a worktree or a submodule.
const GIT_ENTRY = ".git";

interface ReportPlace extends Place {
  /** Paths relative to the working directory can disclose a private folder. */
  readonly external?: true;
}

// A path as the file system spells it: through every link, and on Windows
// with the case of each folder as it is on disk, so that two spellings of
// one folder give one path. A path that is not there stays as it was given,
// as a report can be about a folder that does not exist.
const reportPathOf = async (given: string): Promise<string> => {
  try {
    return await realPathOf(given);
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

// Search only the ancestors in this path. The path itself bounds the work
// even on a volume whose root is also the parent of the root.
const ancestors = (root: string, folder: string): string[] => {
  const folders = [root];
  let current = root;
  for (const part of path
    .relative(root, folder)
    .split(path.sep)
    .filter(Boolean)) {
    current = path.join(current, part);
    folders.push(current);
  }
  return folders;
};

// Within a workspace, the outer checkout owns the paths GitHub annotates.
// An inner .git file can belong to a submodule. Outside the workspace,
// use the nearest repository on the same volume.
const repositoryTopOf = async (
  folder: string,
  bound: string,
): Promise<string> => {
  const folders = outsideCheckout(toPosix(path.relative(bound, folder)))
    ? ancestors(path.parse(folder).root, folder).toReversed()
    : ancestors(bound, folder);
  const lookups = [];
  for (const name of folders) {
    lookups.push(isRepositoryTop(name));
  }
  const tops = await Promise.all(lookups);
  return folders.find((_folder, index) => tops[index] === true) ?? bound;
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
): Promise<ReportPlace> => {
  const folder = await reportPathOf(path.dirname(lockfile));
  const file = path.join(folder, path.basename(lockfile));
  const cwd = await reportPathOf(system.cwd);
  const bound = await reportPathOf(
    settingOf(system.environment, "GITHUB_WORKSPACE") ?? system.cwd,
  );
  const top = await repositoryTopOf(folder, bound);
  const key = toPosix(path.relative(bound, file));
  const name = toPosix(path.relative(top, file));
  return {
    ...(key === name ? {} : { key }),
    file: name,
    ...(outsideCheckout(toPosix(path.relative(bound, cwd)))
      ? { external: true, folder: "" }
      : { folder: toPosix(path.relative(top, cwd)) }),
  };
};

/**
 * Keeps paths outside the job's workspace out of annotations, headings
 * and hidden comment markers. Distinguish external apps by a digest.
 * @param lockfile - Absolute path of the lockfile.
 * @param system - Where the command runs.
 * @returns The names that can be shared on GitHub.
 */
const publicPlaceOf = async (
  lockfile: string,
  system: Pick<System, "cwd" | "environment">,
): Promise<ReportPlace> => {
  const place = await repositoryPlaceOf(lockfile, system);
  const key = place.key ?? place.file;
  if (outsideCheckout(key)) {
    return {
      external: true,
      file: path.basename(lockfile),
      folder: "",
      key: `external-${createHash("sha256").update(key).digest("hex")}`,
    };
  }
  return place;
};

export { publicPlaceOf, repositoryPlaceOf };
export type { ReportPlace };
