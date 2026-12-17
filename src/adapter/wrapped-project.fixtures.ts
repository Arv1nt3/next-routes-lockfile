import type { Adapter, Place } from "./create-adapter.js";
import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { buildOf, functionsOf } from "../core/classify.fixtures.js";
import type { BuildContext } from "./read-build.js";
import type { Environment } from "../shared/environment.js";
import { assert } from "vitest";
import fs from "node:fs/promises";
import { isRecord } from "../shared/guards.js";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

// Stand-ins for a project that has an adapter of its own, and for the build
// that loads the adapter of next-routes-lockfile around it.

/**
 * The adapter a project already has: a module in the project, and the way
 * the project refers to it.
 */
interface InnerModule {
  readonly file: string;
  readonly source: string;
  readonly specifier: string;
}

interface WrappedProject {
  readonly adapter: Adapter;
  readonly context: BuildContext;
  readonly projectDir: string;
}

const SNAPSHOT_NAME = "snapshot.lock";
// The ID that Next.js gives each build of these projects.
const BUILD_ID = "build-1";

// A place with no app and no adapter in it, so that a test finds there only
// what it names itself.
const NOWHERE: Place = {
  argv: ["node", path.resolve("nowhere", "next"), "build"],
  cwd: path.resolve("nowhere"),
  loaded: [],
  self: path.resolve("nowhere", "adapter.js"),
};

const moduleOf = (source: string): InnerModule => ({
  file: "adapter.mjs",
  source,
  specifier: "./adapter.mjs",
});

// What Next.js reports about the build of an app with one page.
const contextOf = (projectDir: string): BuildContext => ({
  buildId: BUILD_ID,
  config: {},
  distDir: path.join(projectDir, ".next"),
  outputs: buildOf({ appPages: functionsOf("/") }).outputs,
  projectDir,
});

// The environment of a build that the command line started for a project.
const runOf = (projectDir: string, specifier: string): Environment => ({
  [INNER_ADAPTER_VARIABLE]: specifier,
  [PROJECT_DIR_VARIABLE]: projectDir,
  [SNAPSHOT_FILE_VARIABLE]: path.join(projectDir, SNAPSHOT_NAME),
});

// Creates a project that holds the module of its adapter.
const writeProject = async (inner: InnerModule): Promise<string> => {
  const projectDir = await makeTempDir();
  const file = path.join(projectDir, inner.file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, inner.source);
  return projectDir;
};

// Loads the adapter for a project that has `inner` as its own adapter, in a
// build that runs in the folder of the project.
const wrapProject = async (inner: InnerModule): Promise<WrappedProject> => {
  const projectDir = await writeProject(inner);
  const adapter = await loadAdapter(runOf(projectDir, inner.specifier), {
    ...NOWHERE,
    cwd: projectDir,
  });
  return { adapter, context: contextOf(projectDir), projectDir };
};

const recordedText = async (file: string): Promise<unknown> => {
  const snapshot: unknown = JSON.parse(await fs.readFile(file, "utf8"));
  assert(isRecord(snapshot));
  return snapshot["lockfile"];
};

export {
  BUILD_ID,
  NOWHERE,
  SNAPSHOT_NAME,
  contextOf,
  moduleOf,
  recordedText,
  runOf,
  wrapProject,
  writeProject,
};
export type { InnerModule };
