import { describe, expect, it, vi } from "vitest";
import { contextOf } from "./wrapped-project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readRecording } from "../build/read-recording.js";
import { recordRoutes } from "./record-routes.js";

vi.setConfig({ testTimeout: 5000 });

interface RecordedShell {
  readonly file: string;
  readonly projectDir: string;
  readonly snapshot: string;
}

const recordShell = async (content: string): Promise<RecordedShell> => {
  const projectDir = await makeTempDir();
  const context = contextOf(projectDir);
  const { distDir, buildId, outputs } = context;
  const snapshot = path.join(projectDir, "recording");
  const file = path.join(distDir, "index.html");
  const prerenders = [
    {
      fallback: {
        filePath: file,
        initialRevalidate: false,
        postponedState: "data",
      },
      id: "/",
      parentOutputId: "/",
    },
  ] as const;
  await fs.mkdir(distDir);
  await Promise.all([
    fs.writeFile(path.join(distDir, "BUILD_ID"), buildId),
    fs.writeFile(
      path.join(distDir, "app-path-routes-manifest.json"),
      '{"/page":"/"}',
    ),
    fs.writeFile(
      path.join(distDir, "prerender-manifest.json"),
      '{"routes":{}}',
    ),
    fs.writeFile(file, content),
  ]);
  await recordRoutes(
    { ...context, outputs: { ...outputs, prerenders } },
    {
      command: ["node", "next", "build"],
      projectDir,
      snapshotFile: snapshot,
    },
  );
  return { file, projectDir, snapshot };
};

const SHELL = "<html><body>Cached</body></html>";

describe("verifying the shells used to classify a build", () => {
  it.each([
    ["", SHELL, "dynamic"],
    [SHELL, "", "ppr"],
  ] as const)(
    "rechecks the recorded %j shell even when all other build data matches",
    async (before, after, mode) => {
      expect.hasAssertions();

      const { file, projectDir, snapshot } = await recordShell(before);
      const asked = { cwd: projectDir, projectDir };

      await expect(readRecording(snapshot, asked)).resolves.toStrictEqual({
        ok: true,
        value: `# next-routes-lockfile format 1\n/ ${mode}\n`,
      });

      await fs.writeFile(file, after);

      await expect(readRecording(snapshot, asked)).resolves.toMatchObject({
        ok: false,
      });
    },
  );

  it("refuses a shell removed after classification", async () => {
    expect.hasAssertions();

    const { file, projectDir, snapshot } = await recordShell(SHELL);
    await fs.rm(file);

    await expect(
      readRecording(snapshot, { cwd: projectDir, projectDir }),
    ).resolves.toMatchObject({ ok: false });
  });
});
