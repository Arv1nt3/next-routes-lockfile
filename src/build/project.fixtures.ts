import type { BuildExit, RunBuild } from "./run-build.js";
import type { Recording } from "./read-recording.js";
import type { Route } from "../core/lockfile.js";
import { SNAPSHOT_FILE_VARIABLE } from "../shared/environment.js";
import type { Subject } from "../report/report.js";
import { buildFingerprint } from "../shared/build-identity.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

// Stand-ins for what a run works on: an app on disk and its build.

const SUBJECT: Subject = {
  accept: "npx next-routes-lockfile update",
  command: "check",
  lockfile: "next-routes.lock",
};

const recordingOf = (routes: readonly Route[]): Recording => ({ routes });

// Stands in for writing the command line of a run again, with its words in
// order and nothing quoted.
const rerun = (dir: string, build: readonly string[]): string =>
  ["again", dir, ...build].join(" ");

// Puts a package that calls itself Next.js, with the script of its command,
// into a folder.
const installNext = async (
  directory: string,
  manifest: string,
): Promise<string> => {
  const packageDir = path.join(directory, "node_modules", "next");
  const binDir = path.join(packageDir, "dist", "bin");
  await fs.mkdir(binDir, { recursive: true });
  await fs.writeFile(path.join(packageDir, "package.json"), manifest);
  await fs.writeFile(path.join(binDir, "next"), "");
  return packageDir;
};

// Creates the folder of an app that has a supported Next.js installed.
const makeProject = async (): Promise<string> => {
  const projectDir = await makeTempDir();
  await installNext(projectDir, '{"version":"16.2.0"}');
  return projectDir;
};

// A build that succeeds and leaves `text` where the adapter would write the
// routes; with no text it reports nothing, like a build without the adapter.
const buildThatRecords =
  (text?: string): RunBuild =>
  async (_command, environment): Promise<BuildExit> => {
    if (text !== undefined) {
      const file = String(environment[SNAPSHOT_FILE_VARIABLE]);
      const distDir = path.dirname(file);
      const buildId = "first";
      await fs.writeFile(path.join(distDir, "BUILD_ID"), buildId);
      await fs.writeFile(path.join(distDir, "prerender-manifest.json"), "{}");
      const fingerprint = await buildFingerprint(distDir);
      await fs.writeFile(
        file,
        JSON.stringify({
          buildId,
          distDir,
          fingerprint,
          lockfile: text,
          shells: [],
        }),
      );
    }
    return 0;
  };

export {
  SUBJECT,
  buildThatRecords,
  installNext,
  makeProject,
  recordingOf,
  rerun,
};
