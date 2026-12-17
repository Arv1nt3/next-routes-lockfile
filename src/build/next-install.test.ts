import {
  MINIMUM_NEXT_VERSION,
  knownFailureOf,
  locateNext,
  supportsAdapters,
} from "./next-install.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { installNext } from "./project.fixtures.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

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
    ["has a version of null", '{"version":null}'],
    ["has a version that is empty", '{"version":""}'],
    // A list of one version reads as that version when made into text.
    ["has a list for a version", '{"version":["16.2.0"]}'],
  ])("says why when the package file %s", async (_case, manifest) => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, manifest);
    const manifestFile = path.join(packageDir, "package.json");

    await expect(locateNext(projectDir)).rejects.toThrow(
      `Cannot read the Next.js that ${projectDir} uses: ${manifestFile} names no version that can be read.`,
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

describe("locateNext with a Next.js left half installed", () => {
  it("says why when the script of the next command is missing", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, '{"version":"16.4.6"}');
    await fs.rm(path.join(packageDir, "dist"), { recursive: true });
    const located = locateNext(projectDir);

    await expect(located).rejects.toThrow(
      `Cannot read the Next.js that ${projectDir} uses: ENOENT`,
    );
    await expect(located).rejects.toThrow(
      `${path.join(packageDir, "dist", "bin", "next")}'.`,
    );
  });

  it("says why when a folder stands where the script should be", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, '{"version":"16.4.6"}');
    const bin = path.join(packageDir, "dist", "bin", "next");
    await fs.rm(bin);
    await fs.mkdir(bin);

    await expect(locateNext(projectDir)).rejects.toThrow(
      `Cannot read the Next.js that ${projectDir} uses: ${bin} is not a file.`,
    );
  });

  it("makes sure the script can be read, since Node.js reads it to run it", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const packageDir = await installNext(projectDir, '{"version":"16.4.6"}');
    const checked = vi.spyOn(fs, "access");
    await locateNext(projectDir);
    const { calls } = checked.mock;
    checked.mockRestore();

    expect(calls).toStrictEqual([
      [path.join(packageDir, "dist", "bin", "next"), fs.constants.R_OK],
    ]);
  });
});

// Puts a Next.js of this version into a new project and looks it up.
const versionFound = async (version: string): Promise<string | undefined> => {
  const projectDir = await makeTempDir();
  await installNext(projectDir, JSON.stringify({ version }));
  try {
    const install = await locateNext(projectDir);
    return install?.version;
  } catch {
    return undefined;
  }
};

describe("the versions locateNext can read", () => {
  it.each([
    "0.0.0",
    "16.4.6",
    "17.0.0",
    "16.10.20",
    "100.0.0",
    "16.6.0-canary.9",
    "16.2.0-rc.1.x-y",
    "16.2.0+build.5",
    "16.2.0+build.5.x",
    "16.2.0-0+20260101.sha-1",
    "16.4.0-canary.10",
    "16.2.0-123",
    "16.2.0-rc.1a",
    "16.2.0-x.b2",
    "16.2.0-x.0",
    "16.2.0-01a",
    "16.2.0-0-1",
    "16.2.0+001",
  ])("reads %s", async (version) => {
    expect.hasAssertions();

    await expect(versionFound(version)).resolves.toBe(version);
  });

  it.each([
    "016.2.0",
    "16.02.0",
    "16.2.00",
    "16.2.0+",
    "16.2.0-",
    "16.2.0-canary..1",
    "16.2.0-canary_1",
    "16.4.0-canary.01",
    "16.2.0-00",
    "16.2.0-rc.1.007",
    "16.2.0+build..5",
    "16.2.0+build_5",
    "16.2",
    "16.2.0.1",
    "latest",
    " 16.2.0",
  ])("refuses %j", async (version) => {
    expect.hasAssertions();

    await expect(versionFound(version)).resolves.toBeUndefined();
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
    "16.4.0-canary.01",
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
        'Next.js before 16.3.0 has a failure of its own here. With an adapter attached, it cannot build a metadata file such as `icon.png` or `opengraph-image.png` in a folder below a dynamic segment, and it stops with "Invariant: failed to find source route" and the path of that file, such as `/blog/[slug]/icon.png`. If that is what the build printed, upgrade Next.js to 16.3.0 or newer, for example with `npm install next@latest`.',
      );
    },
  );

  it("qualifies the standalone trace failure by the bundler that exhibited it", () => {
    expect.hasAssertions();
    expect(knownFailureOf("16.3.3")).toContain("Turbopack");
  });

  it.each(["16.3.0", "16.3.4", "16.3.5-canary.1"])(
    "names the standalone Turbopack failure observed with %s and an adapter",
    (version) => {
      expect.hasAssertions();

      expect(knownFailureOf(version)).toBe(
        'Next.js 16.3.0 to 16.3.4 have a failure of their own here. When an adapter is attached to a Turbopack build with `output: "standalone"`, the build can stop with "ENOENT: no such file or directory" for the file `next-server.js.nft.json`. If that is what the build printed, upgrade Next.js to 16.3.5 or newer, for example with `npm install next@latest`.',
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
