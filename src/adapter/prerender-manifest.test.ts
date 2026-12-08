import { describe, expect, it, vi } from "vitest";
import {
  readRevalidateTimes,
  revalidateTimesOf,
} from "./prerender-manifest.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

interface Case {
  readonly manifest: unknown;
  readonly what: string;
}

const THIRTY_SECONDS = 30;
const ONE_HOUR = 3600;
const MANIFEST = {
  dynamicRoutes: {},
  routes: {
    "/about": { initialRevalidateSeconds: THIRTY_SECONDS },
    "/robots.txt": { initialRevalidateSeconds: false },
    "/sitemap.xml": { initialRevalidateSeconds: ONE_HOUR },
  },
  version: 4,
};
const TIMES = { "/about": THIRTY_SECONDS, "/sitemap.xml": ONE_HOUR };

const writeManifest = async (text: string): Promise<string> => {
  const distDir = await makeTempDir();
  await fs.writeFile(path.join(distDir, "prerender-manifest.json"), text);
  return distDir;
};

describe(revalidateTimesOf, () => {
  it("keeps the routes that revalidate, with their seconds", () => {
    expect.hasAssertions();

    expect(revalidateTimesOf(MANIFEST)).toStrictEqual(TIMES);
  });

  it.each<Case>([
    { manifest: JSON.parse("null"), what: "an empty document" },
    { manifest: "text", what: "a text" },
    { manifest: {}, what: "a manifest without routes" },
    { manifest: { routes: "none" }, what: "routes that are not a list" },
    { manifest: { routes: { "/a": "soon" } }, what: "a route without details" },
    { manifest: { routes: { "/a": {} } }, what: "a route without a time" },
    {
      manifest: { routes: { "/a": { initialRevalidateSeconds: "60" } } },
      what: "a time that is not a number",
    },
  ])("finds no times in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(revalidateTimesOf(manifest)).toStrictEqual({});
  });
});

describe(readRevalidateTimes, () => {
  it("reads the times from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(JSON.stringify(MANIFEST));

    await expect(readRevalidateTimes(distDir)).resolves.toStrictEqual(TIMES);
  });

  it("finds no times in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    await expect(readRevalidateTimes(distDir)).resolves.toStrictEqual({});
  });

  it("fails on a manifest that is not JSON, so nothing wrong is recorded", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest("not json");

    await expect(readRevalidateTimes(distDir)).rejects.toThrow(SyntaxError);
  });
});
