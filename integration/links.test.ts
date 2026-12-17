import { describe, expect, it, vi } from "vitest";
import { readUtf8IfPresent, writeFileAtomically } from "../src/shared/files.ts";
import fs from "node:fs/promises";
import { makeTempDir } from "../src/shared/temp-dir.fixtures.ts";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// These tests make real symbolic links to files, which Windows lets only an
// administrator or a machine in Developer Mode make, so the configuration of
// the integration tests runs them on Linux and macOS only. The unit tests
// cover the same code on every system, with links that the system is asked
// to report.

const LOCKFILE = "next-routes.lock";
const PRIVATE = 0o600;
// With the 4 bytes of `.txt`, a name of 215 bytes: a temporary file named
// after it would pass the 255 bytes that a file name may have.
const LONG_STEM = 211;

// What a link holds, and what reading through it gives.
const seenThrough = async (
  link: string,
): Promise<{ isLink: boolean; leadsTo: string; text: string }> => {
  const stats = await fs.lstat(link);
  return {
    isLink: stats.isSymbolicLink(),
    leadsTo: await fs.readlink(link),
    text: await fs.readFile(link, "utf8"),
  };
};

// The names in a folder, in a fixed order.
const namesIn = async (folder: string): Promise<readonly string[]> => {
  const names = await fs.readdir(folder);
  return names.toSorted();
};

// A new folder with a link named like the lockfile that holds `target`.
const linkIn = async (
  target: string,
): Promise<{ folder: string; link: string }> => {
  const folder = await makeTempDir();
  const link = path.join(folder, LOCKFILE);
  await fs.symlink(target, link);
  return { folder, link };
};

describe("writeFileAtomically through a real symbolic link", () => {
  it("writes the file the link leads to, with its permissions, and keeps the link", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("real.lock");
    const real = path.join(folder, "real.lock");
    await fs.writeFile(real, "old\n");
    await fs.chmod(real, PRIVATE);
    const { mode } = await fs.stat(real);

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toStrictEqual({
      isLink: true,
      leadsTo: "real.lock",
      text: "new\n",
    });
    await expect(fs.stat(real)).resolves.toMatchObject({ mode });
    await expect(namesIn(folder)).resolves.toStrictEqual([
      LOCKFILE,
      "real.lock",
    ]);
  });

  it("writes beside the file in another folder, and leaves the folder of the link as it was", async () => {
    expect.hasAssertions();

    const other = await makeTempDir();
    const real = path.join(other, "real.lock");
    await fs.writeFile(real, "old\n");
    const { folder, link } = await linkIn(real);

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toStrictEqual({
      isLink: true,
      leadsTo: real,
      text: "new\n",
    });
    await expect(namesIn(folder)).resolves.toStrictEqual([LOCKFILE]);
    await expect(namesIn(other)).resolves.toStrictEqual(["real.lock"]);
  });

  it("writes a file whose name leaves no room for a longer one", async () => {
    expect.hasAssertions();

    const name = `${"a".repeat(LONG_STEM)}.txt`;
    const { folder, link } = await linkIn(name);
    await fs.writeFile(path.join(folder, name), "old\n");

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toMatchObject({ text: "new\n" });
    await expect(namesIn(folder)).resolves.toStrictEqual([name, LOCKFILE]);
  });
});

describe("writeFileAtomically through a real symbolic link that leads nowhere yet", () => {
  it("creates the file the link names, and keeps the link", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("target.lock");

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toStrictEqual({
      isLink: true,
      leadsTo: "target.lock",
      text: "new\n",
    });
    await expect(namesIn(folder)).resolves.toStrictEqual([
      LOCKFILE,
      "target.lock",
    ]);
  });

  it("follows a chain of links to the file at its end", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("middle.lock");
    await fs.symlink("sub/end.lock", path.join(folder, "middle.lock"));
    await fs.mkdir(path.join(folder, "sub"));

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toMatchObject({ isLink: true });
    await expect(
      seenThrough(path.join(folder, "middle.lock")),
    ).resolves.toStrictEqual({
      isLink: true,
      leadsTo: "sub/end.lock",
      text: "new\n",
    });
  });

  it("goes up from the folder that a link to a folder leads to, as the system does", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("sub/../target.lock");
    await fs.mkdir(path.join(folder, "a", "b"), { recursive: true });
    await fs.symlink(path.join(folder, "a", "b"), path.join(folder, "sub"));

    await writeFileAtomically(link, "new\n");

    await expect(seenThrough(link)).resolves.toMatchObject({ text: "new\n" });
    await expect(namesIn(path.join(folder, "a"))).resolves.toStrictEqual([
      "b",
      "target.lock",
    ]);
    await expect(namesIn(folder)).resolves.toStrictEqual([
      "a",
      LOCKFILE,
      "sub",
    ]);
  });
});

describe("writeFileAtomically through a real symbolic link it cannot follow", () => {
  it.each(["target/", "target///", "sub/../target/"])(
    "keeps a dangling link to the folder %s without creating a regular file",
    async (name) => {
      expect.hasAssertions();

      const { folder, link } = await linkIn(name);
      await fs.mkdir(path.join(folder, "sub"));

      await expect(writeFileAtomically(link, "new\n")).rejects.toThrow(
        "the symbolic link names a folder",
      );
      await expect(fs.readlink(link)).resolves.toBe(name);
      await expect(namesIn(folder)).resolves.toStrictEqual([LOCKFILE, "sub"]);
    },
  );

  it("refuses a chain ending in an absolute directory target", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("middle");
    const middle = path.join(folder, "middle");
    const target = `${path.join(folder, "target")}/`;
    await fs.symlink(target, middle);

    await expect(writeFileAtomically(link, "new\n")).rejects.toThrow(
      "the symbolic link names a folder",
    );
    await expect(fs.readlink(middle)).resolves.toBe(target);
    await expect(namesIn(folder)).resolves.toStrictEqual(["middle", LOCKFILE]);
  });

  it("refuses a link into a folder that does not exist, and keeps the link", async () => {
    expect.hasAssertions();

    const { link } = await linkIn("missing/target.lock");

    await expect(writeFileAtomically(link, "new\n")).rejects.toMatchObject({
      code: "ENOENT",
    });
    await expect(fs.readlink(link)).resolves.toBe("missing/target.lock");
  });

  it("refuses links that lead to each other", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("other.lock");
    await fs.symlink(LOCKFILE, path.join(folder, "other.lock"));

    await expect(writeFileAtomically(link, "new\n")).rejects.toMatchObject({
      code: "ELOOP",
    });
  });
});

describe("readUtf8IfPresent through a real symbolic link", () => {
  it("reads the file that the link leads to", async () => {
    expect.hasAssertions();

    const { folder, link } = await linkIn("real.lock");
    await fs.writeFile(path.join(folder, "real.lock"), "text\n");

    await expect(readUtf8IfPresent(link)).resolves.toBe("text\n");
  });

  it("finds no file behind a link that leads nowhere", async () => {
    expect.hasAssertions();

    const { link } = await linkIn("nothing.lock");

    await expect(readUtf8IfPresent(link)).resolves.toBeUndefined();
  });
});
