import { describe, expect, it, vi } from "vitest";
import type { FileHandle } from "node:fs/promises";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";
import { writeFileAtomically } from "./files.js";

vi.setConfig({ testTimeout: 5000 });

// What the system was asked to do while a file was written.
interface Calls {
  readonly descriptors: readonly number[];
  readonly modes: readonly (readonly unknown[])[];
  readonly opens: readonly (readonly unknown[])[];
  readonly writes: readonly (readonly unknown[])[];
}

// Read and write for the owner alone, which no new file gets by default.
const OWNER_ONLY = 0o600;
// The mode Node.js gives a new file before the umask.
const NEW_FILE_MODE = 0o666;
const CLOSED = -1;
const TWO_NAMES = 2;
// As long as a name of a file can be on the file systems of Linux, macOS and
// Windows, less one for room to spare.
const LONGEST_NAME = 250;
// The new file that is written beside the file and then takes its place.
const TEMPORARY_FILE: unknown = expect.stringMatching(
  /[/\\]\.next-routes-lockfile-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.tmp$/u,
);

// A file in a folder of its own, holding "old\n".
const makeOldFile = async (): Promise<string> => {
  const file = path.join(await makeTempDir(), "note.txt");
  await fs.writeFile(file, "old\n");
  return file;
};

type WatchedHandle = Readonly<Pick<FileHandle, "fd" | "close">>;

const closeHandles = async (
  handles: readonly WatchedHandle[],
): Promise<void> => {
  const closures = [];
  for (const handle of handles) {
    closures.push(handle.close());
  }
  await Promise.all(closures);
};

// Writes "new\n" to the file and tells which files the system was asked to
// write and to give a mode.
const watchedWrite = async (file: string): Promise<Calls> => {
  const open = fs.open.bind(fs);
  const modes: unknown[][] = [];
  const writes: unknown[][] = [];
  const handles: WatchedHandle[] = [];
  const opens = vi
    .spyOn(fs, "open")
    .mockImplementationOnce(async (name: unknown, flags, permissions) => {
      const handle = await open(String(name), flags, permissions);
      handles.push(handle);
      const chmod = handle.chmod.bind(handle);
      const write = handle.writeFile.bind(handle);
      vi.spyOn(handle, "chmod").mockImplementation(async (mode) => {
        modes.push([mode]);
        await chmod(mode);
      });
      vi.spyOn(handle, "writeFile").mockImplementation(
        async (text: unknown) => {
          writes.push([text]);
          await write(String(text));
        },
      );
      return handle;
    });
  try {
    await writeFileAtomically(file, "new\n");
    return {
      descriptors: handles.map(({ fd }) => fd),
      modes,
      opens: [...opens.mock.calls],
      writes,
    };
  } finally {
    vi.restoreAllMocks();
    await closeHandles(handles);
  }
};

describe("writeFileAtomically when permissions would change meaning", () => {
  it.each(["uid", "gid"] as const)(
    "refuses a change of %s before replacing a file",
    async (key) => {
      expect.hasAssertions();

      const file = await makeOldFile();
      const original = await fs.stat(file);
      const different = Number.MAX_SAFE_INTEGER;
      const stat = vi
        .spyOn(fs, "stat")
        .mockResolvedValueOnce(Object.assign(original, { [key]: different }));
      try {
        await expect(writeFileAtomically(file, "new\n")).rejects.toThrow(
          "replacement would change the owner or group",
        );
        await expect(fs.readFile(file, "utf8")).resolves.toBe("old\n");
        await expect(fs.readdir(path.dirname(file))).resolves.toStrictEqual([
          "note.txt",
        ]);
      } finally {
        stat.mockRestore();
      }
    },
  );
});

describe(writeFileAtomically, () => {
  it("replaces a file and leaves nothing else beside it", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    await writeFileAtomically(file, "new\n");

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
    await expect(fs.readdir(path.dirname(file))).resolves.toStrictEqual([
      "note.txt",
    ]);
  });

  it("puts a new file in the place of the old one", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    const before = await fs.stat(file, { bigint: true });
    await writeFileAtomically(file, "new\n");
    const after = await fs.stat(file, { bigint: true });

    expect(after.ino).not.toBe(before.ino);
  });

  it("writes a file that is not there yet", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    const calls = await watchedWrite(file);

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
    expect(calls).toStrictEqual({
      descriptors: [CLOSED],
      modes: [],
      opens: [[TEMPORARY_FILE, "wx", NEW_FILE_MODE]],
      writes: [["new\n"]],
    });
  });

  it("leaves what was there when the new file cannot take its place", async () => {
    expect.hasAssertions();

    // A folder with a file in it stands in for a file that cannot be
    // replaced: no system renames a file over it.
    const directory = await makeTempDir();
    const folder = path.join(directory, "note.txt");
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, "kept.txt"), "kept\n");

    await expect(writeFileAtomically(folder, "new\n")).rejects.toThrow(
      "it is not a file",
    );
    await expect(fs.readdir(directory)).resolves.toStrictEqual(["note.txt"]);
    await expect(fs.readdir(folder)).resolves.toStrictEqual(["kept.txt"]);
  });
});

describe("writeFileAtomically and the name of the new file", () => {
  it("writes a file whose name is as long as a name can be", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "a".repeat(LONGEST_NAME));
    await fs.writeFile(file, "old\n");
    await writeFileAtomically(file, "new\n");

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
  });

  it("leaves alone a file that was there already under the name it picked", async () => {
    expect.hasAssertions();

    const taken = Object.assign(new Error("EEXIST: file already exists"), {
      code: "EEXIST",
    });
    const file = await makeOldFile();
    const writes = vi.spyOn(fs, "open").mockRejectedValueOnce(taken);
    const removals = vi.spyOn(fs, "rm");

    await expect(writeFileAtomically(file, "new\n")).rejects.toBe(taken);

    const removed = [...removals.mock.calls];
    writes.mockRestore();
    removals.mockRestore();

    expect(removed).toStrictEqual([]);
  });
});

describe("writeFileAtomically and what the old file was", () => {
  it("gives the new file the permissions of the old one from the start", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    await fs.chmod(file, OWNER_ONLY);
    const before = await fs.stat(file);
    const calls = await watchedWrite(file);

    // The mode is given again once the file is written, as the umask may
    // have taken permissions away when the file was made.
    expect(calls).toStrictEqual({
      descriptors: [CLOSED],
      modes: [[before.mode]],
      opens: [[TEMPORARY_FILE, "wx", before.mode]],
      writes: [["new\n"]],
    });
    await expect(fs.stat(file)).resolves.toMatchObject({ mode: before.mode });
  });

  it("preserves every name and byte when it cannot replace a hard link safely", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    const other = path.join(path.dirname(file), "other.txt");
    await fs.link(file, other);
    const { ino } = await fs.stat(file);

    await expect(writeFileAtomically(file, "new\n")).rejects.toThrow(
      "hard links",
    );
    await expect(fs.readFile(file, "utf8")).resolves.toBe("old\n");
    await expect(fs.readFile(other, "utf8")).resolves.toBe("old\n");
    await expect(fs.stat(other)).resolves.toMatchObject({
      ino,
      nlink: TWO_NAMES,
    });
    await expect(fs.stat(file)).resolves.toMatchObject({ nlink: TWO_NAMES });
  });
});
