import { WINDOWS, watchChild } from "../integration/lifetime.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { assemble } from "./assemble.ts";
import { clean } from "./clean.ts";
import fs from "node:fs/promises";
import { makeFolder } from "./repository.fixtures.ts";
import manifest from "../package.json" with { type: "json" };
import { once } from "node:events";
import path from "node:path";
import { spawn } from "node:child_process";

vi.setConfig({ testTimeout: 5000 });

const CONFIG = {
  compilerOptions: {
    declaration: true,
    lib: ["es2024"],
    module: "nodenext",
    noEmitOnError: true,
    outDir: "dist",
    rootDir: "src",
    types: [],
  },
  include: ["src"],
};

const SOURCES = {
  "adapter.ts": 'export { start } from "./sub/start.js";',
  "bin.ts": '#!/usr/bin/env node\nimport "./log.js";',
  "index.ts": 'export type { Shape } from "./shape.js";',
  "lazy.ts": "export const message = 'lazy';",
  "log.ts": "export const message = 'hello';",
  "shape.ts": 'export type Shape = import("./sub/model.js").Model;',
  "sub/model.ts": "export interface Model { name: string }",
  "sub/start.ts": 'export const start = () => import("../lazy.js");',
};

const project = async (): Promise<string> => {
  const root = await makeFolder();
  await fs.mkdir(path.join(root, "src", "sub"), { recursive: true });
  await fs.writeFile(
    path.join(root, "package.json"),
    JSON.stringify({
      scripts: { clean: manifest.scripts.clean },
      type: "module",
    }),
  );
  await fs.writeFile(
    path.join(root, "tsconfig.build.json"),
    JSON.stringify(CONFIG),
  );
  await Promise.all(
    Object.entries(SOURCES).map(
      async ([name, source]: readonly [string, string]) => {
        await fs.writeFile(path.join(root, "src", name), source);
      },
    ),
  );
  return root;
};

const watch = (pid: number | undefined, close: () => Promise<void>): void => {
  if (pid !== undefined) {
    watchChild(pid, close);
  }
};

const compile = async (root: string): Promise<void> => {
  const built = assemble(root, { detached: !WINDOWS, watch });
  // Once the compiler has stopped, let assembly remove its temporary output
  // before the test removes the project.
  onTestFinished(async () => {
    await Promise.allSettled([built]);
  });
  await built;
};

const run = async (cwd: string, command: string): Promise<void> => {
  await fs.symlink(import.meta.dirname, path.join(cwd, "scripts"), "junction");
  const child = spawn(command, {
    cwd,
    detached: !WINDOWS,
    shell: true,
    stdio: "inherit",
    windowsHide: true,
  });
  const close: Promise<readonly unknown[]> = once(child, "close");
  watch(child.pid, async () => {
    await close;
  });
  const closed = await close;
  if (closed[0] !== 0) {
    throw new Error(`The package command failed: ${command}`);
  }
};

const contents = async (folder: string): Promise<string[]> => {
  const entries = await fs.readdir(path.join(folder, "dist"), {
    recursive: true,
  });
  return entries.map((file) => file.replaceAll(path.sep, "/")).toSorted();
};

const EXPECTED = [
  "adapter.d.ts",
  "adapter.js",
  "bin.js",
  "index.d.ts",
  "index.js",
  "lazy.d.ts",
  "lazy.js",
  "log.js",
  "shape.d.ts",
  "sub",
  "sub/model.d.ts",
  "sub/start.d.ts",
  "sub/start.js",
];

describe("the package build", () => {
  it("compiles both entry points and the command with separate type and runtime imports", async () => {
    expect.hasAssertions();

    const folder = await project();
    const dist = path.join(folder, "dist");
    await fs.mkdir(dist);
    await fs.writeFile(path.join(dist, "obsolete.js"), "old");

    await run(folder, manifest.scripts.build);

    await expect(contents(folder)).resolves.toStrictEqual(EXPECTED);
    await expect(
      fs.readFile(path.join(folder, "dist", "bin.js"), "utf8"),
    ).resolves.toMatch(/^#!\/usr\/bin\/env node\n/u);
  });

  it("retains the declarations used by an inferred return type", async () => {
    expect.hasAssertions();

    const folder = await project();

    await clean(folder);
    await compile(folder);

    await expect(contents(folder)).resolves.toStrictEqual(EXPECTED);
  });

  it("does not overwrite a pre-existing distribution folder", async () => {
    expect.hasAssertions();

    const folder = await project();
    const dist = path.join(folder, "dist");
    await fs.mkdir(dist);
    const file = path.join(dist, "index.js");
    await fs.writeFile(file, "previous build");

    await expect(compile(folder)).rejects.toThrow("EEXIST");
    await expect(fs.readFile(file, "utf8")).resolves.toBe("previous build");
  });
});

describe("package build failures", () => {
  it("refuses a distribution symlink without writing through it", async () => {
    expect.hasAssertions();

    const folder = await project();
    const outside = await makeFolder();
    await fs.symlink(outside, path.join(folder, "dist"), "junction");

    await expect(compile(folder)).rejects.toThrow("EEXIST");
    await expect(fs.readdir(outside)).resolves.toStrictEqual([]);
  });

  it("fails and cleans up after a compiler error", async () => {
    expect.hasAssertions();

    const folder = await project();
    await fs.writeFile(
      path.join(folder, "src", "index.ts"),
      "export const bad = ;",
    );

    await expect(compile(folder)).rejects.toThrow("TS1109");
    await expect(contents(folder)).resolves.toStrictEqual([]);
  });
});

describe("distribution cleanup", () => {
  it("removes the previous distribution only in the specified project", async () => {
    expect.hasAssertions();

    const folder = await makeFolder();
    const dist = path.join(folder, "dist");
    await fs.mkdir(dist);
    await fs.writeFile(path.join(dist, "obsolete.js"), "old");

    await clean(folder);

    await expect(fs.readdir(folder)).resolves.toStrictEqual([]);
    await expect(clean("relative")).rejects.toThrow("absolute project path");
  });

  it("runs the clean command without following a distribution link", async () => {
    expect.hasAssertions();

    const folder = await project();
    const outside = await makeFolder();
    const file = path.join(outside, "keep.js");
    await fs.writeFile(file, "keep");
    await fs.symlink(outside, path.join(folder, "dist"), "junction");

    await run(folder, manifest.scripts.clean);

    await expect(fs.readdir(folder)).resolves.not.toContain("dist");
    await expect(fs.readFile(file, "utf8")).resolves.toBe("keep");
  });
});
