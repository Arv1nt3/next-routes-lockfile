import { ADVISORY_URL, ISSUES_URL } from "../shared/links.js";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../shared/environment.js";
import type { RecordedSystem } from "./system.fixtures.js";
import type { RunBuild } from "../build/run-build.js";
import { SNAPSHOT_FILE_VARIABLE } from "../shared/environment.js";
import fs from "node:fs/promises";
import { makeProject } from "../build/project.fixtures.js";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";

vi.setConfig({ testTimeout: 5000 });

const EXIT_ERROR = 2;

// A build that leaves a folder where the adapter writes its routes, so that
// reading them fails in a way nothing expects.
const buildThatBreaksTheSnapshot: RunBuild = async (_command, environment) => {
  await fs.mkdir(String(environment[SNAPSHOT_FILE_VARIABLE]));
  return 0;
};

const appWith = async (
  environment: Environment = {},
): Promise<RecordedSystem> =>
  recordSystem(await makeProject(), buildThatBreaksTheSnapshot, environment);

describe("run that meets an error it did not expect", () => {
  it("reports it as a bug, with the details to send", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check"], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain(
      `✗ next-routes-lockfile ran into an unexpected error.\n\nThis is a bug. Please report it at ${ISSUES_URL} with the details of the error below, after you take out what is private, such as paths and settings of your app. Report a problem that touches security at ${ADVISORY_URL} instead, where only the maintainers read it. The details of the error:\n\n    `,
    );
    expect(app.errors()).toContain("it is not a file");
    expect(app.output()).toBe("");
  });

  it("prints that report as JSON when asked to", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check", "--json"], app.system)).resolves.toBe(
      EXIT_ERROR,
    );

    const document: unknown = JSON.parse(app.output());

    expect(document).toMatchObject({
      command: "check",
      lockfile: "next-routes.lock",
      message: "next-routes-lockfile ran into an unexpected error.",
      status: "error",
    });
    expect(app.errors()).toBe("");
  });

  it("writes that report to the summary of the job", async () => {
    expect.hasAssertions();

    const summaryFile = path.join(await makeProject(), "summary.md");
    const app = await appWith({
      GITHUB_ACTIONS: "true",
      GITHUB_STEP_SUMMARY: summaryFile,
    });
    await run(["check"], app.system);

    await expect(fs.readFile(summaryFile, "utf8")).resolves.toContain(
      "next-routes-lockfile ran into an unexpected error",
    );
  });
});

describe("run that fails while it prints", () => {
  it("reports the error on the error stream", async () => {
    expect.hasAssertions();

    const app = recordSystem(await makeProject(), buildThatBreaksTheSnapshot);
    const system = {
      ...app.system,
      stdout: {
        ...app.system.stdout,
        write: (): never => {
          throw new Error("write EPIPE");
        },
      },
    };

    await expect(run(["check", "--json"], system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain(
      "✗ next-routes-lockfile ran into an unexpected error.\n",
    );
    expect(app.errors()).toContain("Error: write EPIPE");
  });
});
