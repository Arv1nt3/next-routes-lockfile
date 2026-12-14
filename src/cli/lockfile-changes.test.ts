import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PRICING } from "../report/report.fixtures.js";
import type { RunBuild } from "../build/run-build.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const BUILT = serializeLockfile([PRICING]);
const LOCK = "next-routes.lock";
const EXIT_ERROR = 2;

const editDuringBuild =
  (file: string, text?: string): RunBuild =>
  async (command, environment) => {
    await (text === undefined ? fs.rm(file) : fs.writeFile(file, text));
    return buildThatRecords(BUILT)(command, environment);
  };

interface Edit {
  readonly before: string | undefined;
  readonly after: string | undefined;
}

const makeBaseline = async (before?: string): Promise<string> => {
  const cwd = await makeProject();
  if (before !== undefined) {
    await fs.writeFile(path.join(cwd, LOCK), before);
  }
  return cwd;
};

const current = async (file: string): Promise<string | undefined> => {
  const files = await fs.readdir(path.dirname(file));
  return files.includes(LOCK) ? fs.readFile(file, "utf8") : undefined;
};

describe.each(["check", "update"])("%s with concurrent edits", (action) => {
  it.each<Edit>([
    { after: BUILT, before: "old\n" },
    { after: BUILT, before: undefined },
    { after: "edit\n", before: BUILT },
    { after: undefined, before: BUILT },
  ])(
    "refuses a change from $before to $after during the build",
    async ({ before, after }) => {
      expect.hasAssertions();

      const cwd = await makeBaseline(before);
      const file = path.join(cwd, LOCK);
      const app = recordSystem(cwd, editDuringBuild(file, after));

      await expect(run([action], app.system)).resolves.toBe(EXIT_ERROR);
      expect(app.errors()).toContain(
        "next-routes.lock changed during the build",
      );
      expect(app.errors()).toContain("run this again");

      await expect(current(file)).resolves.toBe(after);
    },
  );

  it("refuses an unreadable baseline before a build can remove it", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    await fs.mkdir(path.join(cwd, LOCK));
    const app = recordSystem(cwd, buildThatRecords(BUILT));

    await expect(run([action], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain("Cannot read next-routes.lock");
    expect(app.builds).toHaveLength(0);
  });
});

describe("a lockfile with two names", () => {
  it("checks and keeps matching bytes without breaking the link", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const file = path.join(cwd, LOCK);
    await fs.writeFile(file, BUILT);
    await fs.link(file, path.join(cwd, "other.lock"));
    const before = await fs.stat(file, { bigint: true });
    const app = recordSystem(cwd, buildThatRecords(BUILT));

    await expect(run(["check"], app.system)).resolves.toBe(0);
    await expect(run(["update"], app.system)).resolves.toBe(0);
    await expect(fs.stat(file, { bigint: true })).resolves.toMatchObject({
      ino: before.ino,
      mtimeNs: before.mtimeNs,
      nlink: before.nlink,
    });
  });
});
