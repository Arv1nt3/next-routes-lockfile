import { buildFingerprint, matchesBuild, publish } from "./build-identity.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { hash } from "node:crypto";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const FIRST = "build-one";
const FILES = [
  "prerender-manifest.json",
  "routes-manifest.json",
  "app-path-routes-manifest.json",
  "server/pages-manifest.json",
  "server/middleware-manifest.json",
  "server/app-paths-manifest.json",
];
const digest = hash("sha256", JSON.stringify(FILES));

const writeBuild = async (): Promise<string> => {
  const dir = await makeTempDir();
  await fs.mkdir(path.join(dir, "server"));
  await fs.writeFile(path.join(dir, "BUILD_ID"), FIRST);
  await Promise.all(
    FILES.map(async (file) => {
      await fs.writeFile(path.join(dir, file), file);
    }),
  );
  return dir;
};

describe(buildFingerprint, () => {
  it("binds the manifest order and file contents to the recording", async () => {
    expect.hasAssertions();

    const dir = await writeBuild();

    await expect(buildFingerprint(dir)).resolves.toBe(digest);
  });

  it.each(FILES)(
    "detects a change in %s even with a constant build ID",
    async (file) => {
      expect.hasAssertions();

      const distDir = await writeBuild();
      const note = { buildId: FIRST, distDir, fingerprint: digest, shells: [] };

      await expect(matchesBuild(note)).resolves.toBe(true);

      await fs.writeFile(path.join(distDir, file), "{}");

      await expect(matchesBuild(note)).resolves.toBe(false);
    },
  );

  it("requires the prerender manifest independently of the digest", async () => {
    expect.hasAssertions();

    const dir = await writeBuild();
    await fs.rm(path.join(dir, "prerender-manifest.json"));

    await expect(buildFingerprint(dir)).resolves.toBeUndefined();
  });
});

describe(publish, () => {
  it("retries one sharing violation on concurrent replacement", async () => {
    expect.hasAssertions();

    const dir = await makeTempDir();
    const file = path.join(dir, "snapshot");
    const rename = vi
      .spyOn(fs, "rename")
      .mockRejectedValueOnce({ code: "EPERM" });
    await publish(file, { buildId: FIRST });
    rename.mockRestore();

    await expect(fs.readFile(file, "utf8")).resolves.toBe(
      JSON.stringify({ buildId: FIRST }),
    );
    await expect(fs.readdir(dir)).resolves.toStrictEqual(["snapshot"]);
  });

  it.each(["failed", { code: "ENOSPC" }] as const)(
    "propagates %j without retry",
    async (problem) => {
      expect.hasAssertions();

      const dir = await makeTempDir();
      const rename = vi.spyOn(fs, "rename").mockRejectedValueOnce(problem);

      await expect(publish(path.join(dir, "snapshot"), {})).rejects.toBe(
        problem,
      );

      rename.mockRestore();

      await expect(fs.readdir(dir)).resolves.toStrictEqual([]);
    },
  );
});

describe(matchesBuild, () => {
  it("never looks for an ID relative to the CLI process", async () => {
    expect.hasAssertions();

    const opened = vi.spyOn(fs, "open");
    const verified = await matchesBuild({
      buildId: FIRST,
      distDir: ".next",
      fingerprint: digest,
      shells: [],
    });
    const { calls } = opened.mock;
    opened.mockRestore();

    expect(calls).toStrictEqual([]);
    expect(verified).toBe(false);
  });
});

const SHELL = "prerendered.html";
const HTML = "<html>shell</html>";

describe("shell identity after completion", () => {
  it.each([
    ["", HTML, true],
    [HTML, "", false],
  ] as const)(
    "detects a change in the emptiness of a %j shell",
    async (before, after, empty) => {
      expect.hasAssertions();

      const distDir = await writeBuild();
      const file = path.join(distDir, SHELL);
      await fs.writeFile(file, before);
      const fingerprint = await buildFingerprint(distDir, [{ empty, file }]);
      const note = { buildId: FIRST, distDir, fingerprint, shells: [file] };

      await expect(matchesBuild(note)).resolves.toBe(true);
      await expect(matchesBuild({ ...note, shells: [] })).resolves.toBe(false);

      await fs.writeFile(file, after);

      await expect(matchesBuild(note)).resolves.toBe(false);
    },
  );

  it("refuses a missing or substituted shell even with a matching ID and manifests", async () => {
    expect.hasAssertions();

    const distDir = await writeBuild();
    const file = path.join(distDir, SHELL);
    const fingerprint = await buildFingerprint(distDir, [
      { empty: true, file },
    ]);
    const note = { buildId: FIRST, distDir, fingerprint, shells: [file] };

    await expect(matchesBuild(note)).resolves.toBe(false);

    await fs.mkdir(file);

    await expect(matchesBuild(note)).resolves.toBe(false);
  });

  it.each([
    { shells: false },
    { shells: [false] },
    { shells: [SHELL] },
  ] as const)("does not trust an invalid shell list %j", async ({ shells }) => {
    expect.hasAssertions();

    const distDir = await writeBuild();
    const note = { buildId: FIRST, distDir, fingerprint: digest, shells };
    const checked = vi.spyOn(fs, "stat");

    await expect(matchesBuild(note)).resolves.toBe(false);
    expect(checked).not.toHaveBeenCalled();

    checked.mockRestore();
  });
});
