import { describe, expect, it, vi } from "vitest";
import {
  isDirectory,
  readTextIfPresent,
  readUtf8IfPresent,
  sizeIfPresent,
  toPosix,
} from "./files.js";
import type { FileHandle } from "node:fs/promises";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Node.js gives a handle this descriptor after closing it.
const CLOSED = -1;
const DENIED = new Error("read failed");

const unreadable = async (file: string): Promise<FileHandle> => {
  const handle = await fs.open(file, "wx");
  vi.spyOn(handle, "readFile").mockRejectedValueOnce(DENIED);
  return handle;
};

describe(readTextIfPresent, () => {
  it("releases the opened handle even when a read fails", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    const handle = await unreadable(file);
    const open = vi.spyOn(fs, "open").mockResolvedValueOnce(handle);
    try {
      await expect(readTextIfPresent(file)).rejects.toBe(DENIED);
      expect(open).toHaveBeenCalledWith(file, fs.constants.O_NONBLOCK);
      expect(handle.fd).toBe(CLOSED);
    } finally {
      open.mockRestore();
      await handle.close();
    }
  });

  it("propagates read failures other than absence", async () => {
    expect.hasAssertions();

    await expect(readTextIfPresent("note\0.txt")).rejects.toMatchObject({
      code: "ERR_INVALID_ARG_VALUE",
    });
  });

  it("reads the text of a file", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, "kept\n");

    await expect(readTextIfPresent(file)).resolves.toBe("kept\n");
  });

  it("gives nothing for a file that is not there", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "missing.txt");

    await expect(readTextIfPresent(file)).resolves.toBeUndefined();
  });

  it("fails for a file that is there and cannot be read", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();

    await expect(readTextIfPresent(folder)).rejects.toThrow("it is not a file");
  });
});

describe(readUtf8IfPresent, () => {
  // An e with an acute accent in Latin-1: a byte that UTF-8 never has alone.
  const LATIN1_E_ACUTE = 0xe9;

  it("reads UTF-8 text as it is, a byte order mark and a replacement character included", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, "\u{FEFF}kept \u{FFFD}\n");

    await expect(readUtf8IfPresent(file)).resolves.toBe(
      "\u{FEFF}kept \u{FFFD}\n",
    );
  });

  it("refuses a byte that is not UTF-8", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, Uint8Array.of(LATIN1_E_ACUTE));

    await expect(readUtf8IfPresent(file)).rejects.toMatchObject({
      code: "ERR_ENCODING_INVALID_ENCODED_DATA",
    });
  });

  it("gives nothing for a file that is not there, and fails for a folder", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();

    await expect(
      readUtf8IfPresent(path.join(folder, "missing.txt")),
    ).resolves.toBeUndefined();
    await expect(readUtf8IfPresent(folder)).rejects.toThrow("it is not a file");
  });
});

describe(sizeIfPresent, () => {
  // "kept\n" in UTF-8.
  const KEPT_SIZE = 5;

  it("gives the size of a file in bytes", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, "kept\n");

    await expect(sizeIfPresent(file)).resolves.toBe(KEPT_SIZE);
  });

  it("gives 0 for a file that is not there", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "missing.txt");

    await expect(sizeIfPresent(file)).resolves.toBe(0);
  });

  it("fails for a path that cannot be looked at", async () => {
    expect.hasAssertions();

    // No system takes a NUL character in a path.
    await expect(sizeIfPresent("note\0.txt")).rejects.toMatchObject({
      code: "ERR_INVALID_ARG_VALUE",
    });
  });
});

describe(isDirectory, () => {
  it("tells a folder from a file and from nothing", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const file = path.join(directory, "note.txt");
    await fs.writeFile(file, "");

    await expect(isDirectory(directory)).resolves.toBe(true);
    await expect(isDirectory(file)).resolves.toBe(false);
    await expect(isDirectory(path.join(directory, "missing"))).resolves.toBe(
      false,
    );
  });

  it("takes a path below a file for no folder", async () => {
    expect.hasAssertions();

    // Windows says that such a path leads to nothing, other systems that the
    // file is not a folder.
    const looked = vi
      .spyOn(fs, "stat")
      .mockRejectedValueOnce(
        Object.assign(new Error("no"), { code: "ENOTDIR" }),
      );

    await expect(isDirectory("note.txt/app")).resolves.toBe(false);

    looked.mockRestore();
  });

  it("says why it cannot look at a path", async () => {
    expect.hasAssertions();

    const denied = Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
    });
    const looked = vi.spyOn(fs, "stat").mockRejectedValueOnce(denied);

    await expect(isDirectory("locked/app")).rejects.toBe(denied);

    looked.mockRestore();
  });
});

describe(toPosix, () => {
  it("writes the separators of this system as forward slashes", () => {
    expect.hasAssertions();

    expect(toPosix(path.join("apps", "web", "next-routes.lock"))).toBe(
      "apps/web/next-routes.lock",
    );
  });
});
