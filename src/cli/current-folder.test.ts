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
  it("gives the folder of the process", () => {
    expect.hasAssertions();

    vi.spyOn(process, "cwd").mockReturnValue("/work/app");

    expect(currentFolder()).toBe("/work/app");
  });

  it("gives nothing when the folder was deleted", () => {
    expect.hasAssertions();

    failCwd("ENOENT");

    expect(currentFolder()).toBeUndefined();
  });

  it("passes on any other failure", () => {
    expect.hasAssertions();

    failCwd("EACCES");

    expect(() => currentFolder()).toThrow("EACCES: process.cwd failed");
  });
});
