import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PULL_REQUEST } from "../report/pull-request.fixtures.js";
import { VERSION } from "./version.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";

vi.setConfig({ testTimeout: 5000 });

const DRIFT = 1;
const ERROR = 2;
const HEADER = "# next-routes-lockfile format 1\n";
const REPORT = ["check", "--comment"];
const INSTALLED = [
  { command: `npx next-routes-lockfile@${VERSION}`, source: "registry" },
  { command: "./node_modules/.bin/next-routes-lockfile", source: "archive" },
  { command: "pnpm exec next-routes-lockfile", source: "local" },
] as const;
const SUMMARY = "summary.md";

const job = (cwd: string, source: string): ReturnType<typeof recordSystem> =>
  recordSystem(cwd, buildThatRecords(`${HEADER}/guide dynamic\n`), {
    ...PULL_REQUEST,
    GITHUB_ACTIONS: "true",
    GITHUB_STEP_SUMMARY: path.join(cwd, SUMMARY),
    NEXT_ROUTES_LOCKFILE_ACTION: source,
    npm_config_user_agent: "pnpm/10.0.0",
  });

const expectShared = async (
  app: ReturnType<typeof recordSystem>,
  command: string,
): Promise<void> => {
  const { cwd } = app.system;
  const summary = await fs.readFile(path.join(cwd, SUMMARY), "utf8");

  for (const text of [app.comments().join(""), summary]) {
    expect(text).toContain(`run \`${command}\` from the app folder.`);
    expect(text).not.toContain("--dir");
    expect(text).not.toContain(cwd);
  }
};

describe("commands in reports that omit private details", () => {
  it.each(INSTALLED)(
    "keeps the $source command after a failed build",
    async ({ command, source }) => {
      expect.hasAssertions();

      const app = job(await makeTempDir(), source);

      await expect(run(REPORT, app.system)).resolves.toBe(ERROR);

      await expectShared(app, `${command} check`);
    },
  );

  it.each(INSTALLED)(
    "keeps the $source command for an absolute app directory",
    async ({ command, source }) => {
      expect.hasAssertions();

      const cwd = await makeProject();
      const app = job(cwd, source);

      await expect(run([...REPORT, "--dir", cwd], app.system)).resolves.toBe(
        DRIFT,
      );

      await expectShared(app, `${command} update`);
    },
  );

  it.each(INSTALLED)(
    "keeps the $source command for drift outside the workspace",
    async ({ command, source }) => {
      expect.hasAssertions();

      const app = job(await makeTempDir(), source);
      const dir = await makeProject();
      await fs.writeFile(
        path.join(dir, "next-routes.lock"),
        `${HEADER}/guide static\n`,
      );

      await expect(run([...REPORT, "--dir", dir], app.system)).resolves.toBe(
        DRIFT,
      );

      await expectShared(app, `${command} update`);

      expect(app.comments().join("")).not.toContain(dir);
    },
  );

  it.each(INSTALLED)(
    "uses the $source command for help",
    async ({ command, source }) => {
      expect.hasAssertions();

      const app = job(await makeTempDir(), source);

      await expect(run(["--unknown"], app.system)).resolves.toBe(ERROR);
      expect(app.errors()).toContain(`Run \`${command} --help\``);
    },
  );
});
