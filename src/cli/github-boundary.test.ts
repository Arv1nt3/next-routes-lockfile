import { buildThatRecords, installNext } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PULL_REQUEST } from "../report/pull-request.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";

vi.setConfig({ testTimeout: 5000 });

const TENANT = "private-tenant";
const BEFORE = "# next-routes-lockfile format 1\n/guide static\n";
const AFTER = "# next-routes-lockfile format 1\n/guide dynamic\n";
const CHECK = ["check", "--comment", "--dir"];
const DRIFT = 1;

const appIn = async (parent: string, initial: string): Promise<string> => {
  const app = path.join(parent, TENANT);
  await fs.mkdir(app);
  await installNext(app, '{"version":"16.2.0"}');
  if (initial !== "") {
    await fs.writeFile(path.join(app, "next-routes.lock"), initial);
  }
  return app;
};

const shared = async (
  cwd: string,
  workspace: string,
  args: readonly string[],
): Promise<string> => {
  const summary = path.join(workspace, "summary.md");
  const app = recordSystem(cwd, buildThatRecords(AFTER), {
    ...PULL_REQUEST,
    GITHUB_ACTIONS: "true",
    GITHUB_STEP_SUMMARY: summary,
    GITHUB_WORKSPACE: workspace,
  });

  await expect(run([...CHECK, ...args], app.system)).resolves.toBe(DRIFT);
  expect(app.output()).toContain(TENANT);

  const markdown = await fs.readFile(summary, "utf8");
  const comments = app.comments().join("");

  expect(comments).toContain("next-routes-lockfile");
  expect(markdown).toContain("next-routes-lockfile");

  return [comments, markdown, app.errors()].join("\n");
};

const verifyHidden = (published: string): void => {
  expect(published).not.toContain(TENANT);
  expect(published).not.toContain("--dir");
  expect(published).toContain("next-routes.lock");
};

const wordsOf = (kind: string, dir: string): readonly string[] => {
  if (kind === "absolute") {
    return [dir];
  }
  return kind === "custom" ? [TENANT, "--", "node", TENANT] : [TENANT];
};

describe("shared reports when a folder is outside the workspace", () => {
  it.each([
    { file: BEFORE, kind: "relative" },
    { file: BEFORE, kind: "absolute" },
    { file: BEFORE, kind: "custom" },
    { file: "", kind: "missing" },
  ] as const)(
    "omits the $kind app beneath a private working directory",
    async ({ file, kind }) => {
      expect.hasAssertions();

      const cwd = await makeTempDir();
      const dir = await appIn(cwd, file);
      const published = await shared(
        cwd,
        await makeTempDir(),
        wordsOf(kind, dir),
      );

      verifyHidden(published);

      expect(published).toContain("external-");
    },
  );

  it("omits a private parent name even when it contains the workspace", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const workspace = await appIn(cwd, BEFORE);
    const published = await shared(cwd, workspace, [TENANT]);

    verifyHidden(published);

    expect(published).toContain(
      "<!-- next-routes-lockfile next-routes.lock -->",
    );
  });

  it("follows a directory link before sharing the command", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const app = await appIn(await makeTempDir(), BEFORE);
    await fs.symlink(app, path.join(cwd, TENANT), "junction");
    const published = await shared(cwd, cwd, [TENANT]);

    verifyHidden(published);

    expect(published).toContain("external-");
  });
});
