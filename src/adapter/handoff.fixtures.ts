import type { Adapter } from "./create-adapter.js";
import { assert } from "vitest";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

// Stand-ins for adapters that hand the end of a build to one another, and
// for the calls that Next.js makes to them.

// The path of this adapter, as the config names it while a run is under way.
const OWN_PATH = "/deploy/next-routes-lockfile/adapter.js";
const PHASE = "phase-production-build";

// An adapter that ends the build, and leaves its name in the project.
const COMPLETING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "completing-adapter",
    onBuildComplete: (context) =>
      fs.writeFile(path.join(context.projectDir, "ended-by"), "completing"),
  };
`;

// An adapter that hands the end of the build to the adapter that Next.js
// finds by `specifier`.
const handingTo = (specifier: string): string => `
  export default {
    name: "handing-adapter",
    modifyConfig: (config) => ({ ...config, adapterPath: ${JSON.stringify(specifier)} }),
  };
`;

// Calls `modifyConfig` as Next.js does: as a method of the adapter, with the
// config and what Next.js says about the run.
const modifyThrough = async (
  adapter: Adapter,
  config: object,
): Promise<unknown> => {
  const { modifyConfig } = adapter;
  assert(typeof modifyConfig === "function");
  const modified: unknown = await Reflect.apply(modifyConfig, adapter, [
    config,
    { phase: PHASE },
  ]);
  return modified;
};

// The name of the adapter whose hook ended the build, if one did.
const endedBy = async (projectDir: string): Promise<string | undefined> => {
  const name = await readTextIfPresent(path.join(projectDir, "ended-by"));
  return name;
};

export {
  COMPLETING_ADAPTER,
  OWN_PATH,
  PHASE,
  endedBy,
  handingTo,
  modifyThrough,
};
