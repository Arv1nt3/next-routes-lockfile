import {
  MINIMUM_NEXT_VERSION,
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

  it.each([
    ["has no version", '{"name":"next"}'],
    ["is not an object", '"next"'],
    ["is not JSON", "next"],
  ])("finds nothing when the package file %s", async (_case, manifest) => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    await installNext(projectDir, manifest);

    await expect(locateNext(projectDir)).resolves.toBeUndefined();
  });

  it("finds nothing in an app without Next.js", async () => {
    expect.hasAssertions();

    await expect(locateNext(await makeTempDir())).resolves.toBeUndefined();
  });
});

describe(supportsAdapters, () => {
  it.each([
    MINIMUM_NEXT_VERSION,
    "16.2.5",
    "16.10.0",
    "17.0.0",
    "17.1.0-canary.3",
  ])("accepts %s", (version) => {
    expect.hasAssertions();

    expect(supportsAdapters(version)).toBe(true);
  });

  it.each(["16.1.9", "16.0.0", "15.5.4", "9.5.0", "16", "", "latest"])(
    "rejects %j",
    (version) => {
      expect.hasAssertions();

      expect(supportsAdapters(version)).toBe(false);
    },
  );
});
