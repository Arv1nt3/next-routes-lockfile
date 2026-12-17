import { REPOSITORY, fixtureDir } from "./harness.ts";
import fs from "node:fs/promises";
import { listFiles } from "../scripts/check-repository.ts";
import { onTestFinished } from "vitest";
import path from "node:path";

interface App {
  readonly cwd: string;
  readonly dir: string;
  readonly lockfile: string;
}

// Keep dependencies and package self-references resolvable from the copy,
// without bringing along a previous build or a local .env file.
const copyFixture = async (name: string): Promise<App> => {
  const parent = path.join(REPOSITORY, "reports");
  await fs.mkdir(parent, { recursive: true });
  const cwd = await fs.mkdtemp(path.join(parent, "case-"));
  onTestFinished(async () => {
    await fs.rm(cwd, { force: true, recursive: true });
  });
  const source = fixtureDir(name);
  const dir = path.join(cwd, "fixtures", name);
  const files = await listFiles(source);
  await Promise.all(
    files.map(async (file) => {
      const target = path.join(dir, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(source, file), target);
    }),
  );
  return { cwd, dir, lockfile: path.join(dir, "next-routes.lock") };
};

export { copyFixture };
export type { App };
