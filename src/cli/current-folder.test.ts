import { describe, expect, it, vi } from "vitest";
import { currentFolder } from "./current-folder.js";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

// Makes the process fail to give its folder, with an error of this code.
const failCwd = (code: string): void => {
  vi.spyOn(process, "cwd").mockImplementation(() => {
    throw Object.assign(new Error(`${code}: process.cwd failed`), { code });
  });
};

describe(currentFolder, () => {
  it("gives the folder of the process", async () => {
    expect.hasAssertions();

    vi.spyOn(process, "cwd").mockReturnValue("/work/app");

    await expect(currentFolder([], process.platform)).resolves.toBe(
      "/work/app",
    );
  });

  it("says that the folder is gone when it was deleted", async () => {
    expect.hasAssertions();

    failCwd("ENOENT");

    await expect(currentFolder([], process.platform)).resolves.toStrictEqual({
      detail:
        "It was deleted or moved after the shell went into it. Go to the folder of the app with `cd`, then run this again.",
      headline: "The current folder no longer exists.",
    });
  });

  it("says why the system gives no path for the folder", async () => {
    expect.hasAssertions();

    failCwd("EACCES");

    await expect(currentFolder([], process.platform)).resolves.toStrictEqual({
      detail:
        "Let the user that runs this command open the folder and the folders above it, or go to the folder of the app with `cd`, then run this again.",
      headline:
        "Cannot read the path of the current folder: EACCES: process.cwd failed.",
    });
  });
});
