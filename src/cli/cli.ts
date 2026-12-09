import type { Failure, Report } from "../report/report.js";
import type { Invocation, RunRequest } from "./args.js";
import type { Output, StartingSystem, System } from "./system.js";
import { USAGE, parseInvocation } from "./args.js";
import {
  bugOf,
  describeBug,
  describeUsageError,
  renderJson,
  renderText,
} from "../report/render.js";
import { exitCodeOf, failureReport } from "../report/report.js";
import { targetOf, topicWithoutFolder } from "./target.js";
import type { Target } from "./target.js";
import { VERSION } from "./version.js";
import { commentOnPullRequest } from "../report/comment.js";
import { examine } from "./examine.js";
import { publishToGitHub } from "../report/github.js";
import { runnerOf } from "./package-manager.js";

const EXIT_OK = 0;
const EXIT_ERROR = 2;

// A build and its lockfile are found from the folder the command was run in,
// so without that folder there is nothing to run.
const NO_FOLDER: Failure = {
  detail:
    "It was deleted or moved after the shell went into it. Go to the folder of the app with `cd`, then run this again.",
  headline: "The current folder no longer exists.",
};

// A run that could not tell is an error and goes to the error stream. With
// `--json` every report goes to the output, where a tool reads it.
const print = (
  report: Report,
  json: boolean,
  outputs: Readonly<Record<"stderr" | "stdout", Output>>,
): void => {
  if (json) {
    outputs.stdout.write(renderJson(report));
    return;
  }
  const output = report.status === "error" ? outputs.stderr : outputs.stdout;
  output.write(renderText(report, output.paint));
};

// Once the command line is read, an error that nothing expected ends the run
// like any other failure: in the form the command line asked for, and in the
// job summary of GitHub Actions.
const examineSafely = async (
  request: RunRequest,
  target: Target,
  system: System,
): Promise<Report> => {
  try {
    return await examine(request, target, system);
  } catch (error) {
    return failureReport(target.subject, bugOf(error));
  }
};

const execute = async (
  request: RunRequest,
  system: System,
): Promise<number> => {
  const target = targetOf(request, system);
  const report = await examineSafely(request, target, system);
  print(report, request.json, system);
  await publishToGitHub(report, target.file, system);
  if (request.comment) {
    await commentOnPullRequest(report, target.file, system);
  }
  return exitCodeOf(report);
};

const refuseWithoutFolder = (
  request: RunRequest,
  system: StartingSystem,
): number => {
  print(
    failureReport(topicWithoutFolder(request), NO_FOLDER),
    request.json,
    system,
  );
  return EXIT_ERROR;
};

// Answers a command line that asks for no build.
const answer = (
  invocation: Exclude<Invocation, RunRequest>,
  system: StartingSystem,
): number => {
  if (invocation.kind === "invalid") {
    system.stderr.write(
      describeUsageError(
        invocation.problem,
        runnerOf(system.environment),
        system.stderr.paint,
      ),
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
  system: StartingSystem,
): Promise<number> => {
  try {
    const invocation = parseInvocation(argv, system.platform);
    if (invocation.kind !== "run") {
      return answer(invocation, system);
    }
    const { cwd } = system;
    return cwd === undefined
      ? refuseWithoutFolder(invocation, system)
      : await execute(invocation, { ...system, cwd });
  } catch (error) {
    system.stderr.write(describeBug(error, system.stderr.paint));
    return EXIT_ERROR;
  }
};

export { run };
