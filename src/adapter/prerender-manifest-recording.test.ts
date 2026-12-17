import { assert, describe, expect, it, vi } from "vitest";
import type { Attempt } from "../build/attempt.js";
import { buildOf } from "../core/classify.fixtures.js";
import { contextOf } from "./wrapped-project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readRecording } from "../build/read-recording.js";
import { recordRoutes } from "./record-routes.js";

vi.setConfig({ testTimeout: 5000 });

const MINUTE = 60;
const NOTHING: unknown = JSON.parse("null");
const SITEMAP = {
  dataRoute: NOTHING,
  initialRevalidateSeconds: MINUTE,
  srcRoute: NOTHING,
};
const ABOUT = {
  dataRoute: "/about.rsc",
  initialRevalidateSeconds: false,
  srcRoute: "/about",
};
const INVALID_ENTRY =
  "Expected a valid path, srcRoute, dataRoute and initialRevalidateSeconds for every entry in routes.";

// Metadata arrives as a file, with its ISR interval only in the manifest.
// Record and read through the real snapshot so any silent downgrade to
// static would be visible at the same boundary as a successful check.
const recordSitemap = async (text: string): Promise<Attempt<string>> => {
  const projectDir = await makeTempDir();
  const context = contextOf(projectDir);
  const { buildId, distDir } = context;
  const snapshotFile = path.join(projectDir, "recording");
  const filePath = path.join(distDir, "server", "app", "sitemap.xml.body");
  const { outputs } = buildOf({
    staticFiles: [{ filePath, id: "/sitemap.xml" }],
  });
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await Promise.all([
    fs.writeFile(filePath, "data"),
    fs.writeFile(path.join(distDir, "BUILD_ID"), buildId),
    fs.writeFile(path.join(distDir, "prerender-manifest.json"), text),
  ]);
  await recordRoutes(
    { ...context, outputs },
    { command: ["node", "next", "build"], projectDir, snapshotFile },
  );
  return readRecording(snapshotFile, { cwd: projectDir, projectDir });
};

const expectRefusal = async (text: string, problem: string): Promise<void> => {
  const result = await recordSitemap(text);
  assert.ok(!result.ok);

  expect(result.failure.evidence).toContain(
    `The build produced a malformed prerender-manifest.json. ${problem} Route modes and revalidation times cannot be verified. Check that no build step rewrites this file. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run \`./node_modules/.bin/next-routes-lockfile check\`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run \`yarn next-routes-lockfile check\` if no script has that name.`,
  );
};

describe("recording metadata from a prerender manifest", () => {
  it("uses the ISR interval of a valid path among other entries", async () => {
    expect.hasAssertions();

    const routes = { "/about": ABOUT, "/sitemap.xml": SITEMAP };

    await expect(
      recordSitemap(JSON.stringify({ routes })),
    ).resolves.toStrictEqual({
      ok: true,
      value:
        "# next-routes-lockfile format 1\n/sitemap.xml isr revalidate=60\n",
    });
  });

  it("accepts an empty routes object", async () => {
    expect.hasAssertions();

    await expect(recordSitemap('{"routes":{}}')).resolves.toStrictEqual({
      ok: true,
      value: "# next-routes-lockfile format 1\n/sitemap.xml static\n",
    });
  });

  it("explains unreadable JSON", async () => {
    expect.hasAssertions();

    await expectRefusal("{broken", "The file is not valid JSON.");
  });

  it.each(["null", "{}", '{"routes":null}', '{"routes":[]}'])(
    "refuses to record from a damaged manifest %j",
    async (text) => {
      expect.hasAssertions();

      await expectRefusal(text, "Expected an object named routes.");
    },
  );
});

describe("recording metadata with damaged route entries", () => {
  it.each([
    { ...SITEMAP, srcRoute: "relative" },
    { ...SITEMAP, dataRoute: "relative" },
    { ...SITEMAP, initialRevalidateSeconds: "60" },
    { ...SITEMAP, initialRevalidateSeconds: undefined },
  ] as const)("rejects an invalid metadata entry %j", async (entry) => {
    expect.hasAssertions();

    const routes = { "/about": ABOUT, "/sitemap.xml": entry };

    await expectRefusal(JSON.stringify({ routes }), INVALID_ENTRY);
  });

  it("refuses a partial result even when the metadata entry is valid", async () => {
    expect.hasAssertions();

    const routes = { "/sitemap.xml": SITEMAP, about: ABOUT };

    await expectRefusal(JSON.stringify({ routes }), INVALID_ENTRY);
  });
});
