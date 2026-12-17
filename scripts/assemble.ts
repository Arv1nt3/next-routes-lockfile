import type { Dirent } from "node:fs";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import manifest from "../package.json" with { type: "json" };
import { once } from "node:events";
import path from "node:path";
import process from "node:process";
import { reachable } from "./package-files.ts";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

const TSC = fileURLToPath(
  new URL("bin/tsc", import.meta.resolve("typescript/package.json")),
);
const ENTRIES = [
  ...Object.values(manifest.bin),
  ...Object.values(manifest.exports).flatMap(
    (target: string | Readonly<Record<string, string>>) =>
      typeof target === "string" ? [target] : Object.values(target),
  ),
]
  .filter((file) => file !== "./package.json")
  .map((file) => path.posix.relative("dist", file));

/** A caller supervising the compilation can stop the compiler and its workers. */
interface Lifetime {
  readonly detached: boolean;
  readonly watch: (pid: number | undefined, close: () => Promise<void>) => void;
}

const compile = async (
  cwd: string,
  folder: string,
  lifetime: Lifetime | undefined,
): Promise<void> => {
  const compiler = spawn(
    process.execPath,
    [TSC, "--project", "tsconfig.build.json", "--outDir", folder],
    { cwd, detached: lifetime?.detached, windowsHide: true },
  );
  const close: Promise<readonly unknown[]> = once(compiler, "close");
  lifetime?.watch(compiler.pid, async () => {
    await close;
  });
  const [closed, output, errors] = await Promise.all([
    close,
    text(compiler.stdout),
    text(compiler.stderr),
  ]);
  if (closed[0] !== 0) {
    throw new Error(
      `${output}${errors}TypeScript failed. Fix its diagnostics and run \`npm run build\` again.`,
    );
  }
};

const select = async (folder: string): Promise<ReadonlySet<string>> => {
  const entries = await fs.readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries.filter((entry: Readonly<Dirent>) => entry.isFile());
  const outputs = await Promise.all(
    files.map(async (entry: Readonly<Dirent>) => {
      const full = path.join(entry.parentPath, entry.name);
      const file = path.relative(folder, full).replaceAll(path.sep, "/");
      return [file, await fs.readFile(full, "utf8")] as const;
    }),
  );
  return reachable(ENTRIES, outputs);
};

/**
 * Builds a fresh distribution from the package entry points.
 * @param root - Project folder after npm run clean.
 * @param lifetime - How to supervise the compiler when the caller can be interrupted.
 */
const assemble = async (root: string, lifetime?: Lifetime): Promise<void> => {
  // Refuse to overwrite an existing folder if called outside the clean build.
  const dist = path.resolve(root, "dist");
  await fs.mkdir(dist);
  const folder = await fs.mkdtemp(path.join(dist, ".compiler-"));
  try {
    await compile(root, folder, lifetime);
    const files = await select(folder);
    await Promise.all(
      [...files].map(async (file) => {
        const target = path.join(dist, file);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.rename(path.join(folder, file), target);
      }),
    );
  } finally {
    await fs.rm(folder, { recursive: true });
  }
};

export { assemble };
