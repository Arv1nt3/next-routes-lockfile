import type { CallGitHub } from "./github-api.js";
import type { RecordedSystem } from "../cli/system.fixtures.js";
import type { Report } from "./report.js";
import { buildThatRecords } from "../build/project.fixtures.js";
import { commentOnPullRequest } from "./comment.js";
import path from "node:path";
import { publicPlaceOf } from "./repository-place.js";
import { recordSystem } from "../cli/system.fixtures.js";

// A job of pull request 7 of acme/shop that comments on it. The app is in the
// folder `shop`, where the command line runs.

type JobEnvironment = RecordedSystem["system"]["environment"];

/** The folder of the app. */
const SHOP_DIR: string = path.resolve("shop");
const LOCKFILE = path.join(SHOP_DIR, "next-routes.lock");

/** What GitHub puts in the environment of the job. */
const JOB: JobEnvironment = {
  GITHUB_REF: "refs/pull/7/merge",
  GITHUB_REPOSITORY: "acme/shop",
};

/** The same job with its token, in the variable that the action uses. */
const PULL_REQUEST: JobEnvironment = {
  ...JOB,
  NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
};

/** How a warning about a comment starts in the log of the job. */
const WARNING =
  "::warning title=next-routes-lockfile::Could not comment on the pull request.";

/**
 * Comments on the pull request through a stand-in for GitHub.
 * @param report - The report to comment with.
 * @param github - The stand-in.
 * @param environment - The environment of the job.
 * @returns The system the comment ran in, to look at what it printed.
 */
const commentThrough = async (
  report: Report,
  github: CallGitHub,
  environment: JobEnvironment = PULL_REQUEST,
): Promise<RecordedSystem> => {
  const recorded = recordSystem(SHOP_DIR, buildThatRecords(), environment);
  const place = await publicPlaceOf(LOCKFILE, recorded.system);
  await commentOnPullRequest(report, place, { ...recorded.system, github });
  return recorded;
};

export { JOB, PULL_REQUEST, SHOP_DIR, WARNING, commentThrough };
export type { JobEnvironment };
