import type { Attempt } from "../build/attempt.js";
import type { BuildOutputs } from "../core/build-result.js";
import { buildOf } from "../core/classify.fixtures.js";
import { contextOf } from "./wrapped-project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readRecording } from "../build/read-recording.js";
import { recordRoutes } from "./record-routes.js";

const APP = "app-path-routes-manifest.json";
const SERVER = "server/app-paths-manifest.json";
const ROUTES = "routes-manifest.json";
const EDGE = "server/middleware-manifest.json";

interface Build {
  readonly app?: string;
  readonly sources?: string;
  readonly routes?: string;
  readonly middleware?: string;
  readonly outputs?: Partial<BuildOutputs>;
}

const record = async (build: Build): Promise<Attempt<string>> => {
  const projectDir = await makeTempDir();
  const context = contextOf(projectDir);
  const { buildId, distDir } = context;
  const snapshotFile = path.join(projectDir, "recording");
  const files: readonly (readonly [string, string | undefined])[] = [
    [APP, build.app],
    [EDGE, build.middleware],
    [ROUTES, build.routes],
    [SERVER, build.sources],
    ["BUILD_ID", buildId],
    ["prerender-manifest.json", '{"routes":{}}'],
  ];
  await fs.mkdir(path.join(distDir, "server"), { recursive: true });
  await Promise.all(
    files.map(async ([file, text]) => {
      if (text !== undefined) {
        await fs.writeFile(path.join(distDir, file), text);
      }
    }),
  );
  await recordRoutes(
    { ...context, outputs: buildOf(build.outputs ?? {}).outputs },
    { command: ["node", "next", "build"], projectDir, snapshotFile },
  );
  return readRecording(snapshotFile, { cwd: projectDir, projectDir });
};

export { APP, EDGE, ROUTES, SERVER, record };
export type { Build };
