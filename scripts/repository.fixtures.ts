import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { finished } from "node:stream/promises";
import fs from "node:fs/promises";
import { onTestFinished } from "vitest";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

interface SourceFile {
  readonly path: string;
  readonly text: string;
}

interface Repository {
  readonly output: () => string;
  readonly root: string;
  readonly write: (text: string) => void;
}

// Joined from parts, so that this file passes the check it helps to test.
const CLEAN = "const answer = 42;\n";
// The comment on the first line of SUPPRESSED, as a report names it.
const SUPPRESSED_MARKER: string = ["@ts", "ignore"].join("-");
const SUPPRESSED: string = ["// ", SUPPRESSED_MARKER, "\n", CLEAN].join("");

// A folder for the running test, removed when the test ends.
const makeFolder = async (): Promise<string> => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "suppressions-"));
  onTestFinished(async () => {
    await fs.rm(folder, { force: true, recursive: true });
  });
  return folder;
};

const sent = async (write: () => Promise<void>): Promise<Error | undefined> => {
  try {
    await write();
    return undefined;
  } catch (error) {
    return new Error("Could not write to Git.", { cause: error });
  }
};

// The test can time out while Git is still writing its index. Finish each
// process before the earlier hook removes the repository it is writing to.
const startGit = (
  root: string,
  command: readonly string[],
): {
  child: ChildProcessWithoutNullStreams;
  exit: Promise<readonly unknown[]>;
} => {
  const child = spawn("git", command, { cwd: root, windowsHide: true });
  const exit: Promise<readonly unknown[]> = once(child, "close");
  onTestFinished(async () => {
    if (
      typeof child.exitCode !== "number" &&
      typeof child.signalCode !== "string"
    ) {
      child.kill("SIGKILL");
    }
    await exit;
  });
  return { child, exit };
};

// Runs Git in a folder, with the given text as its input, and gives what it
// printed. A command that fails stops the test with what Git said, so that no
// test goes on from a repository that is not as it thinks.
const git = async (
  root: string,
  command: readonly string[],
  input?: string,
): Promise<string> => {
  const { child, exit } = startGit(root, command);
  const writing = sent(async () => {
    await finished(child.stdin, { readable: false });
  });
  // Even an empty string schedules a write, which can fail after a
  // command that does not read its input has already exited.
  child.stdin.end(input);
  const [closed, printed, said, error] = await Promise.all([
    exit,
    text(child.stdout),
    text(child.stderr),
    writing,
  ]);
  if (closed[0] !== 0) {
    throw new Error(`git ${command.join(" ")} failed: ${said}`);
  }
  if (error !== undefined) {
    throw error;
  }
  return printed;
};

// The mode with which Git stores a symbolic link.
const LINK_MODE = "120000";

// Makes an empty folder in a repository and a link to it that Git tracks.
// Windows lets a test make a junction without special rights, and Node.js
// takes a junction for a symbolic link, as it is elsewhere. Git for Windows
// takes it for a folder, so the link goes into the index by hand, as Git
// stores a link: a file that holds the path it leads to, with the mode of a
// link. The folder stays empty, or Git for Windows would list its files again
// below the link.
const trackLinkToFolder = async (
  root: string,
  link: string,
  folder: string,
): Promise<void> => {
  const target = path.join(root, folder);
  await fs.mkdir(target);
  await fs.symlink(target, path.join(root, link), "junction");
  const blob = await git(root, ["hash-object", "-w", "--stdin"], target);
  await git(root, [
    "update-index",
    "--add",
    "--cacheinfo",
    `${LINK_MODE},${blob.trim()},${link}`,
  ]);
};

// A Git repository with the given files, none of them staged, that also
// collects what a check prints.
const makeRepository = async (
  files: readonly SourceFile[],
): Promise<Repository> => {
  const root = await makeFolder();
  await git(root, ["init", "--quiet"]);
  await Promise.all(
    files.map(async (file) => {
      const target = path.join(root, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.text);
    }),
  );
  const printed: string[] = [];
  return {
    output: (): string => printed.join(""),
    root,
    write: (chunk: string): void => {
      printed.push(chunk);
    },
  };
};

export {
  CLEAN,
  SUPPRESSED,
  SUPPRESSED_MARKER,
  git,
  makeFolder,
  makeRepository,
  startGit,
  trackLinkToFolder,
};
