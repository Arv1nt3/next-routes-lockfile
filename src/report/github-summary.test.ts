import { DRIFT_REPORT, MATCH_REPORT, driftOfMany } from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../shared/environment.js";
import type { RecordedSystem } from "../cli/system.fixtures.js";
import { buildThatRecords } from "../build/project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { publishToGitHub } from "./github.js";
import { recordSystem } from "../cli/system.fixtures.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 5000 });

/** A job that runs in a folder of its repository. */
interface Job {
  readonly lockfile: string;
  readonly recorded: RecordedSystem;
  readonly summaryFile: string;
}

// What GitHub takes of a summary from one step.
const SUMMARY_ROOM = 1_048_576;
// Enough routes for a summary that is longer than that.
const MANY_ROUTES = 30_000;
// The lockfile of the job, from the root of its repository.
const FILE = "apps/web/next-routes.lock";
const PLACE = { file: FILE, folder: "apps/web" };

// A job for an app in a folder of its repository. Its summary goes to a file
// of its own, as in GitHub Actions.
const startJob = async (environment: Environment = {}): Promise<Job> => {
  const repository = await makeTempDir();
  const cwd = path.join(repository, "apps", "web");
  const summaryFile = path.join(repository, "summary.md");
  return {
    lockfile: path.join(cwd, "next-routes.lock"),
    recorded: recordSystem(cwd, buildThatRecords(), {
      GITHUB_STEP_SUMMARY: summaryFile,
      GITHUB_WORKSPACE: repository,
      ...environment,
    }),
    summaryFile,
  };
};

describe("publishToGitHub with a summary of the job", () => {
  it("adds every report to the summary", async () => {
    expect.hasAssertions();

    const job = await startJob();
    await publishToGitHub(MATCH_REPORT, job.lockfile, job.recorded.system);
    await publishToGitHub(DRIFT_REPORT, job.lockfile, job.recorded.system);

    await expect(fs.readFile(job.summaryFile, "utf8")).resolves.toBe(
      summarize(MATCH_REPORT, PLACE, SUMMARY_ROOM) +
        summarize(DRIFT_REPORT, PLACE, SUMMARY_ROOM),
    );
    expect(job.recorded.errors()).toBe("");
  });

  it("names the lockfile by its path in the repository", async () => {
    expect.hasAssertions();

    const job = await startJob();
    await publishToGitHub(MATCH_REPORT, job.lockfile, job.recorded.system);
    const summary = await fs.readFile(job.summaryFile, "utf8");

    expect(summary.split("\n").at(0)).toBe(
      "### next-routes-lockfile: <code>apps/web/next-routes&#46;lock</code>",
    );
  });
});

describe("publishToGitHub with a summary it cannot write whole", () => {
  it("keeps to the size that GitHub takes", async () => {
    expect.hasAssertions();

    const job = await startJob();
    const report = driftOfMany(MANY_ROUTES);
    await publishToGitHub(report, job.lockfile, job.recorded.system);
    const { size } = await fs.stat(job.summaryFile);

    expect(size).toBeLessThanOrEqual(SUMMARY_ROOM);
    await expect(fs.readFile(job.summaryFile, "utf8")).resolves.toBe(
      summarize(report, PLACE, SUMMARY_ROOM),
    );
  });

  it("warns when the summary cannot be written, and leaves the run alone", async () => {
    expect.hasAssertions();

    // A folder is in the place of the file.
    const job = await startJob({ GITHUB_STEP_SUMMARY: await makeTempDir() });
    await publishToGitHub(DRIFT_REPORT, job.lockfile, job.recorded.system);

    expect(job.recorded.errors()).toMatch(
      /^::warning title=next-routes-lockfile::Could not write the summary of the job\. E[A-Z]+: .+[^.]\.\n$/u,
    );
  });
});
