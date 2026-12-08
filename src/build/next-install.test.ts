import {
  MINIMUM_NEXT_VERSION,
  knownFailureOf,
  locateNext,
  supportsAdapters,
} from "./next-install.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Puts a package that calls itself Next.js into a project.
const installNext = async (
  projectDir: string,
  manifest: string,
): Promise<string> => {
  const packageDir = path.join(projectDir, "node_modules", "next");
  await fs.mkdir(packageDir, { recursive: true });
  await fs.writeFile(path.join(packageDir, "package.json"), manifest);
  return packageDir;
};

describe(locateNext, () => {
  it("finds the version and the command script of the app's Next.js", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, '{"version":"16.4.6"}');

    await expect(locateNext(projectDir)).resolves.toStrictEqual({
      bin: path.join(packageDir, "dist", "bin", "next"),
      version: "16.4.6",
    });
  });

  it("finds a Next.js that a folder above the app holds", async () => {
    expect.hasAssertions();

    const workspaceDir = await makeTempDir();
    const projectDir = path.join(workspaceDir, "apps", "web");
    await fs.mkdir(projectDir, { recursive: true });
    await installNext(workspaceDir, '{"version":"16.2.0"}');

    await expect(locateNext(projectDir)).resolves.toMatchObject({
      version: "16.2.0",
    });
  });

  it("finds nothing in an app without Next.js", async () => {
    expect.hasAssertions();

    await expect(locateNext(await makeTempDir())).resolves.toBeUndefined();
  });
});

describe("locateNext with a broken Next.js", () => {
  it.each([
    ["has no version", '{"name":"next"}'],
    ["has a version that is not text", '{"version":16}'],
    ["has a version that is empty", '{"version":null}'],
  ])("says why when the package file %s", async (_case, manifest) => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, manifest);
    const manifestFile = path.join(packageDir, "package.json");

    await expect(locateNext(projectDir)).rejects.toThrow(
      `Cannot read the Next.js that ${projectDir} uses: ${manifestFile} names no version.`,
    );
  });

  it.each([
    ["is not JSON", "next"],
    ["is not an object", '"next"'],
  ])("says why when the package file %s", async (_case, manifest) => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    await installNext(projectDir, manifest);
    const located = locateNext(projectDir);

    await expect(located).rejects.toThrow(
      `Cannot read the Next.js that ${projectDir} uses: Invalid package config `,
    );
    await expect(located).rejects.toThrow(/[^.]package\.json\.$/u);
  });

  it("keeps the error it could not read Next.js for as the cause", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    await installNext(
      projectDir,
      '{"version":"16.3.0","exports":{".":"./index.js"}}',
    );

    await expect(locateNext(projectDir)).rejects.toMatchObject({
      cause: { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" },
    });
  });
});

describe(supportsAdapters, () => {
  it("names the first version that reports how routes render", () => {
    expect.hasAssertions();
    expect(MINIMUM_NEXT_VERSION).toBe("16.2.0");
  });

  it.each([
    MINIMUM_NEXT_VERSION,
    "16.2.5",
    "16.10.0",
    "17.0.0",
    "17.1.0-canary.3",
    "16.2.1-canary.0",
    "16.6.0-canary.9",
    "16.2.10",
    "16.2.0+build.5",
  ])("accepts %s", (version) => {
    expect.hasAssertions();

    expect(supportsAdapters(version)).toBe(true);
  });

  it.each([
    "16.1.9",
    "16.0.0",
    "15.5.4",
    "9.5.0",
    "16",
    "16.2",
    "",
    "latest",
    "16.2.0-canary.3",
    "16.2.0-rc.1",
    "16.1.99-canary.0",
    "v16.2.0",
    "16.2.0 ",
  ])("rejects %j", (version) => {
    expect.hasAssertions();

    expect(supportsAdapters(version)).toBe(false);
  });
});

describe(knownFailureOf, () => {
  it.each(["16.2.0", "16.2.12", "16.3.0-canary.4"])(
    "names the metadata file that %s cannot build with an adapter",
    (version) => {
      expect.hasAssertions();

      expect(knownFailureOf(version)).toBe(
        'Next.js before 16.3.0 has a failure of its own here. With an adapter attached, it cannot build a metadata file such as `icon.png` or `opengraph-image.png` in a folder below a dynamic segment, and it stops with "Invariant: failed to find source route". If that is what the build printed, upgrade Next.js to 16.3.0 or newer, for example with `npm install next@latest`.',
      );
    },
  );

  it.each(["16.3.0", "16.3.4", "16.3.5-canary.1"])(
    "names the standalone build that %s cannot finish with an adapter",
    (version) => {
      expect.hasAssertions();

      expect(knownFailureOf(version)).toBe(
        'Next.js 16.3.0 to 16.3.4 have a failure of their own here. With an adapter attached, they cannot finish the build of an app that has `output: "standalone"` in its `next.config`, and they stop with "ENOENT: no such file or directory" for the file `next-server.js.nft.json`. If that is what the build printed, upgrade Next.js to 16.3.5 or newer, for example with `npm install next@latest`.',
      );
    },
  );

  it.each([
    "16.3.5",
    "16.3.8",
    "16.3.10",
    "16.4.0",
    "16.4.6",
    "17.0.0",
    "16.6.0-canary.9",
  ])("names no failure for %s", (version) => {
    expect.hasAssertions();

    expect(knownFailureOf(version)).toBeUndefined();
  });
});
