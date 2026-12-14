import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";
import { writeFileAtomically } from "./files.js";

vi.setConfig({ testTimeout: 5000 });

// Windows lets few users make a symbolic link, so these tests have the system
// say that a path is a link, and where it leads. A junction, which any user
// may make, stands in for a folder reached through a link. On Linux and macOS,
// `integration/links.test.ts` writes through real links.

// A file in a folder of its own, holding "old\n".
const makeOldFile = async (): Promise<string> => {
  const file = path.join(await makeTempDir(), "note.txt");
  await fs.writeFile(file, "old\n");
  return file;
};

// Has the system say once that `file` is a link that leads to `leadsTo`,
// writes "new\n" through it, and tells which paths were read as links.
const writeThroughLink = async (
  file: string,
  leadsTo: string,
): Promise<readonly (readonly unknown[])[]> => {
  const followed = vi
    .spyOn(fs, "readlink")
    .mockResolvedValueOnce(Buffer.from(leadsTo));
  await writeFileAtomically(file, "new\n");
  const calls = [...followed.mock.calls];
  followed.mockRestore();
  return calls;
};

describe("writeFileAtomically and symbolic links", () => {
  it.each(["target/", "target///", `target${path.sep}`])(
    "never creates a file when the target %s has to be a folder",
    async (target) => {
      expect.hasAssertions();

      const directory = await makeTempDir();
      const link = path.join(directory, "note.txt");
      vi.spyOn(fs, "readlink").mockResolvedValueOnce(Buffer.from(target));
      try {
        await expect(writeFileAtomically(link, "new\n")).rejects.toThrow(
          "the symbolic link names a folder",
        );
        await expect(fs.readdir(directory)).resolves.toStrictEqual([]);
      } finally {
        vi.restoreAllMocks();
      }
    },
  );

  it("replaces the file that a symbolic link leads to, and keeps the link", async () => {
    expect.hasAssertions();

    const link = await makeOldFile();
    const real = await makeOldFile();
    const resolved = vi
      .spyOn(fs, "realpath")
      .mockResolvedValueOnce(Buffer.from(real));
    const renamed = vi.spyOn(fs, "rename");
    await writeFileAtomically(link, "new\n");
    const calls = {
      renames: [...renamed.mock.calls],
      resolved: [...resolved.mock.calls],
    };
    vi.restoreAllMocks();

    await expect(fs.readFile(real, "utf8")).resolves.toBe("new\n");
    // Only the file it leads to is replaced, not the link.
    expect(calls).toStrictEqual({
      renames: [[expect.any(String), real]],
      resolved: [[link, "buffer"]],
    });
  });
});

describe("writeFileAtomically and a link to a file that is not there yet", () => {
  it("makes the file that the link leads to", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const link = path.join(directory, "note.txt");
    const target = path.join(await fs.realpath(directory), "target.txt");
    const calls = await writeThroughLink(link, "target.txt");

    await expect(fs.readFile(target, "utf8")).resolves.toBe("new\n");
    await expect(fs.readdir(directory)).resolves.toStrictEqual(["target.txt"]);
    expect(calls).toStrictEqual([
      [link, "buffer"],
      [target, "buffer"],
    ]);
  });

  it("follows a relative link from the folder that really holds it", async () => {
    expect.hasAssertions();

    const directory = await fs.realpath(await makeTempDir());
    await fs.mkdir(path.join(directory, "real"));
    await fs.mkdir(path.join(directory, "deep"));
    const alias = path.join(directory, "deep", "alias");
    await fs.symlink(path.join(directory, "real"), alias, "junction");
    await writeThroughLink(path.join(alias, "note.txt"), "../target.txt");

    await expect(
      fs.readFile(path.join(directory, "target.txt"), "utf8"),
    ).resolves.toBe("new\n");
  });

  it("writes nothing when it cannot tell whether the path is a link", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const refusal = Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
    });
    const followed = vi.spyOn(fs, "readlink").mockRejectedValueOnce(refusal);

    await expect(
      writeFileAtomically(path.join(directory, "note.txt"), ""),
    ).rejects.toBe(refusal);

    followed.mockRestore();

    await expect(fs.readdir(directory)).resolves.toStrictEqual([]);
  });
});

describe("writeFileAtomically and Unicode in link targets", () => {
  it.each(["x-\uFFFD", "\uFEFFtarget"])(
    "keeps every character in %s",
    async (name) => {
      expect.hasAssertions();

      const directory = await makeTempDir();
      await writeThroughLink(path.join(directory, "link"), name);

      await expect(fs.readdir(directory)).resolves.toStrictEqual([name]);
      await expect(
        fs.readFile(path.join(directory, name), "utf8"),
      ).resolves.toBe("new\n");
    },
  );
});

describe("writeFileAtomically and a link to an absolute path", () => {
  it("makes the file at that path", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const link = path.join(directory, "note.txt");
    const target = path.join(await fs.realpath(await makeTempDir()), "a.txt");
    const calls = await writeThroughLink(link, target);

    await expect(fs.readFile(target, "utf8")).resolves.toBe("new\n");
    await expect(fs.readdir(directory)).resolves.toStrictEqual([]);
    expect(calls).toStrictEqual([
      [link, "buffer"],
      [target, "buffer"],
    ]);
  });
});

describe("writeFileAtomically and a link whose target goes past a link to a folder", () => {
  it("has the system find the folder of the target", async () => {
    expect.hasAssertions();

    const directory = await fs.realpath(await makeTempDir());
    const elsewhere = await fs.realpath(await makeTempDir());
    // Joined by hand: `path.join` would take `sub/..` away before the system
    // could follow `sub`.
    const sub = [directory, "sub", ".."].join(path.sep);
    // The system finds the folder of `sub/..` where the link `sub` leads.
    const resolved = vi
      .spyOn(fs, "realpath")
      .mockResolvedValueOnce(Buffer.from(directory))
      .mockResolvedValueOnce(Buffer.from(elsewhere));
    await writeThroughLink(
      path.join(directory, "note.txt"),
      ["sub", "..", "target.txt"].join(path.sep),
    );
    const calls = [...resolved.mock.calls];
    resolved.mockRestore();

    await expect(
      fs.readFile(path.join(elsewhere, "target.txt"), "utf8"),
    ).resolves.toBe("new\n");
    expect(calls).toStrictEqual([
      [directory, "buffer"],
      [sub, "buffer"],
    ]);
  });
});
