import fs from "node:fs/promises";
import { onTestFinished } from "vitest";
import os from "node:os";
import path from "node:path";

// Creates a folder for the running test and removes it when the test ends.
// The path is the real one, so it compares equal to what Node.js reports for
// it later on systems whose temporary folder is a symlink.
const makeTempDir = async (): Promise<string> => {
  const parent = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(
    path.join(parent, "next-routes-lockfile-"),
  );
  onTestFinished(async () => {
    await fs.rm(directory, { force: true, recursive: true });
  });
  return directory;
};

export { makeTempDir };
