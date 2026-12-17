import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PRICING } from "../report/report.fixtures.js";
import { PULL_REQUEST } from "../report/pull-request.fixtures.js";
import type { RunBuild } from "../build/run-build.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const SECRET = "sample-tenant";
const BUILT = serializeLockfile([PRICING]);
const DRIFT = 1;
const ERROR = 2;

const makeJob = async (
  build: RunBuild,
): Promise<{ app: ReturnType<typeof recordSystem>; summary: string }> => {
  const cwd = await makeProject();
  const summary = path.join(cwd, "summary.md");
  const app = recordSystem(cwd, build, {
    ...PULL_REQUEST,
    GITHUB_STEP_SUMMARY: summary,
  });
  return { app, summary };
};

describe("custom build commands in GitHub reports", () => {
  it("keeps build arguments out of summaries and comments including their prompts", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));
    await fs.writeFile(
      path.join(app.system.cwd, "next-routes.lock"),
      serializeLockfile([]),
    );

    await expect(
      run(["check", "--comment", "--", "node", SECRET], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.output()).toContain(SECRET);
    expect(app.comments().join("")).toContain(
      "Use the same custom build command as this job.",
    );

    const published = [
      app.comments().join(""),
      await fs.readFile(summary, "utf8"),
    ];

    expect(published.join("\n")).not.toContain(SECRET);
    await expect(fs.readFile(summary, "utf8")).resolves.toContain("/pricing");
  });

  it("hides build failure details from the public surfaces", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(
      vi.fn<RunBuild>().mockResolvedValue(ERROR),
    );

    await expect(
      run(["check", "--comment", "--", SECRET], app.system),
    ).resolves.toBe(ERROR);
    expect(app.errors()).toContain(SECRET);
    expect(app.comments().join("")).not.toContain(SECRET);

    const markdown = await fs.readFile(summary, "utf8");

    expect(markdown).not.toContain(SECRET);
    expect(markdown).toContain(
      "The check with a custom build command could not finish&#46;**\n\nCheck the step log for private details, correct the problem, then run the same custom build command again.",
    );
  });
});

describe("successful custom builds", () => {
  it("keeps the original success result for a matching build", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));
    await fs.writeFile(path.join(app.system.cwd, "next-routes.lock"), BUILT);

    await expect(run(["check", "--", SECRET], app.system)).resolves.toBe(0);
    await expect(fs.readFile(summary, "utf8")).resolves.toContain(
      "matches this build",
    );
    await expect(fs.readFile(summary, "utf8")).resolves.not.toContain(
      "custom build command",
    );
  });
});

const prepareFile = async (cwd: string, file: string): Promise<void> => {
  if (file !== "") {
    await fs.writeFile(path.join(cwd, "next-routes.lock"), file);
  }
};

const DAMAGED =
  "# next-routes-lockfile format 1\n<<<<<<< ours\n/item/[id] static paths=*\n";
const CUSTOM = ["check", "--comment", "--", "node", SECRET];

const expectPrivateGuidance = (text: string): void => {
  expect(text).toContain("Use the same custom build command");
  expect(text).not.toContain("update command below");
  expect(text).not.toContain("PowerShell");
  expect(text).not.toContain(SECRET);
};

describe("shell guidance when a shared command must be hidden", () => {
  it.each([
    { code: DRIFT, file: "", kind: "missing" },
    { code: ERROR, file: DAMAGED, kind: "conflicted" },
  ] as const)(
    "keeps Windows instructions local for a $kind lockfile",
    async ({ code, file }) => {
      expect.hasAssertions();

      const { app, summary } = await makeJob(buildThatRecords(BUILT));
      await prepareFile(app.system.cwd, file);
      const system = { ...app.system, platform: "win32" };

      await expect(run(CUSTOM, system)).resolves.toBe(code);
      expect(app.output() + app.errors()).toContain(
        "Use PowerShell 7 to run this command.",
      );

      const markdown = await fs.readFile(summary, "utf8");

      expectPrivateGuidance(markdown);
      expectPrivateGuidance(app.comments().join(""));
    },
  );

  it("explains how to resolve the conflict without pointing to a hidden command", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));
    await prepareFile(app.system.cwd, DAMAGED);

    await expect(run(CUSTOM, app.system)).resolves.toBe(ERROR);
    expect(app.errors()).toContain("npx next-routes-lockfile update -- node");

    const markdown = await fs.readFile(summary, "utf8");

    for (const publicText of [markdown, app.comments().join("")]) {
      expect(publicText).toContain("Keep paths=*");

      expectPrivateGuidance(publicText);
    }
  });
});

describe("platform-specific copy instructions", () => {
  it("uses the POSIX command on Linux without a PowerShell prompt", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));

    await expect(run(["check", "--comment"], app.system)).resolves.toBe(DRIFT);
    expect(app.output()).toContain("npx next-routes-lockfile update");
    expect(app.output()).not.toContain("PowerShell");
    expect(app.comments().join("")).not.toContain("PowerShell");
    await expect(fs.readFile(summary, "utf8")).resolves.not.toContain(
      "powershell",
    );
  });

  it("does not offer a command when the build already matches", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));
    await fs.writeFile(path.join(app.system.cwd, "next-routes.lock"), BUILT);

    await expect(
      run(["check"], { ...app.system, platform: "win32" }),
    ).resolves.toBe(0);
    expect(app.output()).not.toContain("PowerShell");
    await expect(fs.readFile(summary, "utf8")).resolves.not.toContain(
      "PowerShell",
    );
  });

  it("labels the shell required for an update in text and GitHub reports", async () => {
    expect.hasAssertions();

    const { app, summary } = await makeJob(buildThatRecords(BUILT));

    await expect(
      run(["check", "--comment"], { ...app.system, platform: "win32" }),
    ).resolves.toBe(DRIFT);
    expect(app.output()).toContain("PowerShell 7");
    expect(app.comments().join("")).toContain("PowerShell 7");
    await expect(fs.readFile(summary, "utf8")).resolves.toContain(
      "```powershell",
    );
  });
});
