import { describe, expect, it, onTestFinished, vi } from "vitest";
import { currentFolder } from "./current-folder.js";
import fs from "node:fs/promises";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

const REPLACED = "/work/\uFFFD";
const REFUSED = {
  detail:
    "Invalid UTF-8 can select a different app or command. Use UTF-8 names without U+FFFD in the arguments and go to the app with `cd`. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.",
  headline:
    "Cannot determine the original bytes of the working directory or command line.",
};

const restore = (): void => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
};

describe("paths that Node.js could have decoded with replacement", () => {
  it.each([
    ["--dir", REPLACED],
    ["--", "node", REPLACED],
  ])(
    "refuses ambiguous POSIX command arguments after %s",
    async (...args: readonly string[]) => {
      expect.hasAssertions();

      await expect(
        currentFolder(["update", ...args], "linux"),
      ).resolves.toStrictEqual(REFUSED);
    },
  );
});

describe("the original working directory", () => {
  it("uses the original bytes of the current directory", async () => {
    expect.hasAssertions();

    restore();
    vi.spyOn(process, "cwd").mockReturnValue(REPLACED);
    const raw = vi
      .spyOn(fs, "realpath")
      .mockResolvedValue(Buffer.from(REPLACED));

    await expect(currentFolder(["check"], "darwin")).resolves.toBe(REPLACED);
    expect(raw).toHaveBeenCalledWith(".", "buffer");
  });

  it("blocks an invalid byte before selecting a valid lookalike path", async () => {
    expect.hasAssertions();

    restore();
    vi.spyOn(process, "cwd").mockReturnValue(REPLACED);
    vi.spyOn(fs, "realpath").mockResolvedValue(
      Buffer.from("/work/ÿ", "latin1"),
    );

    await expect(currentFolder(["check"], "linux")).resolves.toStrictEqual(
      REFUSED,
    );
  });

  it("keeps Unicode arguments from the Windows wide command line", async () => {
    expect.hasAssertions();

    restore();
    vi.spyOn(process, "cwd").mockReturnValue(REPLACED);
    const raw = vi.spyOn(fs, "realpath");

    await expect(currentFolder(["--dir", REPLACED], "win32")).resolves.toBe(
      REPLACED,
    );
    expect(raw).not.toHaveBeenCalled();
  });

  it("does not resolve the ordinary current directory", async () => {
    expect.hasAssertions();

    restore();
    const raw = vi.spyOn(fs, "realpath");

    await expect(currentFolder(["check"], "linux")).resolves.toBe(
      process.cwd(),
    );
    expect(raw).not.toHaveBeenCalled();
  });
});
