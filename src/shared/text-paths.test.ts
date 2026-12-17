import { describe, expect, it, vi } from "vitest";
import { realPathOf, writeFileAtomically } from "./files.js";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const createFile = async (): Promise<string> => {
  const file = path.join(await makeTempDir(), "target");
  await fs.writeFile(file, "old");
  return file;
};

const observeIdentity = (file: string): void => {
  vi.spyOn(fs, "realpath").mockResolvedValueOnce(file);
  vi.spyOn(fs, "stat");
  vi.spyOn(fs, "lstat");
};

describe("real paths returned as text despite a request for bytes", () => {
  it("can replace a file after identifying its real name", async () => {
    expect.hasAssertions();

    const file = await createFile();
    observeIdentity(file);
    try {
      await writeFileAtomically(file, "new");

      expect(fs.stat).toHaveBeenCalledWith(file, { bigint: true });
      expect(fs.lstat).toHaveBeenCalledWith(file, { bigint: true });
      await expect(fs.readFile(file, "utf8")).resolves.toBe("new");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("refuses a name that points to a different file on the same device", async () => {
    expect.hasAssertions();

    const file = await createFile();
    const neighbor = await createFile();
    vi.spyOn(fs, "realpath").mockResolvedValueOnce(neighbor);
    try {
      await expect(writeFileAtomically(file, "new")).rejects.toThrow(
        "the resolved path does not identify the original file",
      );
      await expect(fs.readFile(file, "utf8")).resolves.toBe("old");
      await expect(fs.readFile(neighbor, "utf8")).resolves.toBe("old");
    } finally {
      vi.restoreAllMocks();
    }
  });
});

const OTHER_DEVICE = 1n;
const UNKNOWN_INODE = 0n;

const mockIdentity = async (file: string, reason: string): Promise<void> => {
  const original = await fs.stat(file, { bigint: true });
  const candidate = await fs.lstat(file, { bigint: true });
  if (reason === "device") {
    candidate.dev += OTHER_DEVICE;
  } else {
    original.ino = UNKNOWN_INODE;
    candidate.ino = UNKNOWN_INODE;
  }
  vi.spyOn(fs, "realpath").mockResolvedValueOnce(file);
  vi.spyOn(fs, "stat").mockResolvedValueOnce(original);
  vi.spyOn(fs, "lstat").mockResolvedValueOnce(candidate);
};

describe("file identity when realpath cannot return bytes", () => {
  it.each(["device", "unknown inode"])(
    "refuses an unverified identity for %s",
    async (reason) => {
      expect.hasAssertions();

      const file = await createFile();
      await mockIdentity(file, reason);
      try {
        await expect(realPathOf(file)).rejects.toThrow(
          "the resolved path does not identify the original file",
        );
      } finally {
        vi.restoreAllMocks();
      }
    },
  );
});

describe("symbolic links returned as text", () => {
  it("keeps a byte order mark in a missing target's name", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const link = path.join(folder, "link");
    const target = "\uFEFFtarget";
    vi.spyOn(fs, "readlink").mockResolvedValueOnce(target);
    try {
      await writeFileAtomically(link, "new");

      await expect(fs.readdir(folder)).resolves.toStrictEqual([target]);
      await expect(
        fs.readFile(path.join(folder, target), "utf8"),
      ).resolves.toBe("new");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("preserves the requirement for a directory at a trailing slash", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    vi.spyOn(fs, "readlink").mockResolvedValueOnce("missing/");
    try {
      await expect(
        writeFileAtomically(path.join(folder, "link"), "new"),
      ).rejects.toThrow("the symbolic link names a folder");
      await expect(fs.readdir(folder)).resolves.toStrictEqual([]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

const ambiguousLink = async (
  name: string,
): Promise<{
  readonly file: string;
  readonly neighbor: string;
}> => {
  const folder = await makeTempDir();
  const neighbor = path.join(folder, "bad\uFFFDname");
  await fs.writeFile(neighbor, "keep");
  vi.spyOn(fs, "realpath").mockResolvedValueOnce(path.join(folder, name));
  vi.spyOn(fs, "readlink").mockResolvedValueOnce(name);
  return { file: path.join(folder, "link"), neighbor };
};

describe("ambiguous text paths", () => {
  it.each(["bad\uFFFDname", "bad\uD800name"])(
    "refuses %s as a real name and as a link target",
    async (name) => {
      expect.hasAssertions();

      const { file, neighbor } = await ambiguousLink(name);
      try {
        await expect(realPathOf(neighbor)).rejects.toThrow("ambiguous text");
        await expect(writeFileAtomically(file, "new")).rejects.toThrow(
          "ambiguous text",
        );
        await expect(fs.readFile(neighbor, "utf8")).resolves.toBe("keep");
      } finally {
        vi.restoreAllMocks();
      }
    },
  );

  it("refuses a parent that the filesystem may have collapsed before following links", async () => {
    expect.hasAssertions();

    const file = await createFile();
    const folder = path.dirname(file);
    const link = path.join(folder, "link");
    vi.spyOn(fs, "readlink").mockResolvedValueOnce("alias/../target");
    vi.spyOn(fs, "realpath").mockResolvedValue(folder);
    try {
      await expect(writeFileAtomically(link, "new")).rejects.toThrow(
        "parent directory",
      );
      await expect(fs.readFile(file, "utf8")).resolves.toBe("old");
    } finally {
      vi.restoreAllMocks();
    }
  });
});

// A virtual filesystem may resolve a nonexistent directory to the directory
// containing the link. The OS still sees a dangling link.
const virtualFolder = async (
  name: string,
): Promise<{
  readonly file: string;
  readonly neighbor: string;
}> => {
  const folder = await makeTempDir();
  const file = path.join(folder, "link");
  const neighbor = path.join(folder, "neighbor");
  await fs.writeFile(neighbor, "old");
  vi.spyOn(fs, "readlink").mockResolvedValueOnce(`virtual/${name}`);
  vi.spyOn(fs, "realpath")
    .mockResolvedValueOnce(Buffer.from(folder))
    .mockResolvedValueOnce(Buffer.from(folder));
  return { file, neighbor };
};

describe("directories resolved as text", () => {
  it.each(["neighbor", "absent"])(
    "never follows a missing target into a virtual folder to write %s",
    async (name) => {
      expect.hasAssertions();

      const { file, neighbor } = await virtualFolder(name);
      try {
        await expect(writeFileAtomically(file, "new")).rejects.toThrow(
          "cannot verify the parent directory",
        );
        await expect(fs.readFile(neighbor, "utf8")).resolves.toBe("old");
        await expect(fs.readdir(path.dirname(file))).resolves.toStrictEqual([
          "neighbor",
        ]);
      } finally {
        vi.restoreAllMocks();
      }
    },
  );

  it("checks the original path before a text lookup can collapse a parent", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = [folder, "alias", ".."].join(path.sep);
    vi.spyOn(fs, "realpath").mockResolvedValueOnce(folder);
    try {
      await expect(realPathOf(file)).rejects.toThrow("parent directory");
    } finally {
      vi.restoreAllMocks();
    }
  });
});
