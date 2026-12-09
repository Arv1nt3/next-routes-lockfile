import { describe, expect, it, vi } from "vitest";
import { prerenderedOf, readPrerendered } from "./prerender-manifest.js";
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
// As Next.js writes it: the rendered paths under `routes`, the shells of the
// routes with dynamic segments under `dynamicRoutes`.
const MANIFEST = {
  dynamicRoutes: { "/blog/[slug]": { fallback: false } },
  routes: {
    "/about": { initialRevalidateSeconds: THIRTY_SECONDS },
    "/blog/a": { initialRevalidateSeconds: false },
    "/robots.txt": { initialRevalidateSeconds: false },
    "/sitemap.xml": { initialRevalidateSeconds: ONE_HOUR },
  },
  version: 4,
};
const PRERENDERED = {
  paths: ["/about", "/blog/a", "/robots.txt", "/sitemap.xml"],
  revalidateTimes: { "/about": THIRTY_SECONDS, "/sitemap.xml": ONE_HOUR },
};
const NOTHING = { paths: [], revalidateTimes: {} };

const writeManifest = async (text: string): Promise<string> => {
  const distDir = await makeTempDir();
  await fs.writeFile(path.join(distDir, "prerender-manifest.json"), text);
  return distDir;
};

describe(prerenderedOf, () => {
  it("gives every rendered path, and the seconds of those that revalidate", () => {
    expect.hasAssertions();

    expect(prerenderedOf(MANIFEST)).toStrictEqual(PRERENDERED);
  });

  it.each<Case>([
    { manifest: JSON.parse("null"), what: "an empty document" },
    { manifest: "text", what: "a text" },
    { manifest: {}, what: "a manifest without routes" },
    { manifest: { routes: "none" }, what: "routes that are not a list" },
  ])("finds nothing in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual(NOTHING);
  });

  it.each<Case>([
    { manifest: { routes: { "/a": "soon" } }, what: "a route without details" },
    { manifest: { routes: { "/a": {} } }, what: "a route without a time" },
    {
      manifest: { routes: { "/a": { initialRevalidateSeconds: "60" } } },
      what: "a time that is not a number",
    },
  ])("finds a path without a time in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual({
      paths: ["/a"],
      revalidateTimes: {},
    });
  });
});

describe(readPrerendered, () => {
  it("reads the paths and times from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(JSON.stringify(MANIFEST));

    await expect(readPrerendered(distDir)).resolves.toStrictEqual(PRERENDERED);
  });

  it("finds nothing in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    await expect(readPrerendered(distDir)).resolves.toStrictEqual(NOTHING);
  });

  it("fails on a manifest that is not JSON, so nothing wrong is recorded", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest("not json");

    await expect(readPrerendered(distDir)).rejects.toThrow(SyntaxError);
  });
});
