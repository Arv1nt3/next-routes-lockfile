import { describe, expect, it, onTestFinished, vi } from "vitest";
import { BINDINGS_VARIABLE } from "./shared/environment.js";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { makeTempDir } from "./shared/temp-dir.fixtures.js";
import { modifyThrough } from "./adapter/handoff.fixtures.js";
import path from "node:path";
import { registerAdapter } from "./adapter/bindings.js";

vi.setConfig({ testTimeout: 5000 });

// Load a CommonJS configuration module through Node, as Next.js does. The
// package is installed under an alias and the adapter is relative to it.
const loadServer = async (): Promise<void> => {
  const root = await makeTempDir();
  const server = path.join(root, "dist", "server");
  const config = path.join(server, "config.js");
  await fs.mkdir(server, { recursive: true });
  await fs.writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ name: "next", type: "commonjs" }),
  );
  await fs.writeFile(config, "module.exports = {};");
  await fs.writeFile(
    path.join(server, "late.mjs"),
    "export default {modifyConfig(config){return {...config,owner:'late'}}};",
  );
  const loader = createRequire(import.meta.url);
  loader(config);
  onTestFinished(() => {
    Reflect.deleteProperty(loader.cache, config);
  });
};

describe("the adapter imported before the project loads Next.js", () => {
  it("uses the current loader and refuses to guess after another is loaded", async () => {
    expect.hasAssertions();

    vi.stubEnv(BINDINGS_VARIABLE, "");
    const adapterPath = registerAdapter("./late.mjs");
    const { default: adapter } = await import("./adapter.js");
    await loadServer();

    await expect(
      modifyThrough(adapter, { adapterPath }),
    ).resolves.toStrictEqual({
      adapterPath,
      owner: "late",
    });

    await loadServer();

    await expect(modifyThrough(adapter, { adapterPath })).rejects.toThrow(
      "multiple Next.js installations",
    );
  });
});
