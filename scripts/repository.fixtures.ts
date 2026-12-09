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

// Runs Git in a folder. A command that fails stops the test with what Git
// said, so that no test goes on from a repository that is not as it thinks.
const git = async (root: string, command: readonly string[]): Promise<void> => {
  const child = spawn("git", command, {
    cwd: root,
    stdio: ["ignore", "ignore", "pipe"],
  });
  const said = text(child.stderr);
  const closed: readonly unknown[] = await once(child, "close");
  if (closed[0] !== 0) {
    throw new Error(`git ${command.join(" ")} failed: ${await said}`);
  }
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
};
