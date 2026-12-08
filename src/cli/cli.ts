import type { Invocation, RunRequest } from "./args.js";
import { USAGE, parseInvocation } from "./args.js";
import { check, targetOf, update } from "./commands.js";
import {
  describeBug,
  describeUsageError,
  renderJson,
  renderText,
} from "../report/render.js";
import { exitCodeOf, failureReport } from "../report/report.js";
import type { Report } from "../report/report.js";
import type { System } from "./system.js";
import type { Target } from "./commands.js";
import { VERSION } from "./version.js";
import { commentOnPullRequest } from "../report/comment.js";
import { planBuild } from "../build/plan-build.js";
import { publishToGitHub } from "../report/github.js";
import { recordBuild } from "../build/record-build.js";

const EXIT_OK = 0;
const EXIT_ERROR = 2;

const examine = async (
  request: RunRequest,
  target: Target,
  system: System,
): Promise<Report> => {
  const { projectDir } = target;
  const plan = await planBuild({
    command: request.build,
    cwd: system.cwd,
    projectDir,
  });
  if (!plan.ok) {
    return failureReport(target.subject, plan.failure);
  }
  const recording = await recordBuild(plan.value, {
    build: system.build,
    environment: system.environment,
    projectDir,
  });
  if (!recording.ok) {
    return failureReport(target.subject, recording.failure);
  }
  return request.command === "check"
    ? check(target, recording.value)
    : update(target, recording.value);
};

// A run that could not tell is an error and goes to the error stream. With
// `--json` every report goes to the output, where a tool reads it.
const print = (report: Report, json: boolean, system: System): void => {
  if (json) {
    system.stdout.write(renderJson(report));
    return;
  }
  const output = report.status === "error" ? system.stderr : system.stdout;
  output.write(renderText(report, output.paint));
};

const execute = async (
  request: RunRequest,
  system: System,
): Promise<number> => {
  const target = targetOf(request, system);
  const report = await examine(request, target, system);
  print(report, request.json, system);
  await publishToGitHub(report, target.file, system);
  if (request.comment) {
    await commentOnPullRequest(report, target.file, system);
  }
  return exitCodeOf(report);
};

// Answers a command line that asks for no build.
const answer = (
  invocation: Exclude<Invocation, RunRequest>,
  system: System,
): number => {
  if (invocation.kind === "invalid") {
    system.stderr.write(
      describeUsageError(invocation.problem, system.stderr.paint),
    );
    return EXIT_ERROR;
  }
  system.stdout.write(invocation.kind === "help" ? USAGE : `${VERSION}\n`);
  return EXIT_OK;
};

/**
 * Runs the command line.
 * @param argv - The arguments after the program name.
 * @param system - What the command line touches outside itself.
 * @returns The exit code: 0 when routes match or were written, 1 when they
 *   differ from the lockfile, 2 when the run could not tell.
 */
const run = async (
  argv: readonly string[],
  system: System,
): Promise<number> => {
  try {
    const invocation = parseInvocation(argv);
    return invocation.kind === "run"
      ? await execute(invocation, system)
      : answer(invocation, system);
  } catch (error) {
    system.stderr.write(describeBug(error, system.stderr.paint));
    return EXIT_ERROR;
  }
};

export { run };
