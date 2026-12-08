import type { Invocation, RunRequest } from "./args.js";
import type { StartingSystem, System } from "./system.js";
import { USAGE, parseInvocation } from "./args.js";
import {
  describeBug,
  describeUsageError,
  headlineOf,
  renderJson,
  renderText,
} from "../report/render.js";
import type { Report } from "../report/report.js";
import { VERSION } from "./version.js";
import { commentOnPullRequest } from "../report/comment.js";
import { examine } from "./examine.js";
import { exitCodeOf } from "../report/report.js";
import { publishToGitHub } from "../report/github.js";
import { runnerOf } from "./package-manager.js";
import { targetOf } from "./target.js";

const EXIT_OK = 0;
const EXIT_ERROR = 2;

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

// A build and its lockfile are found from the folder the command was run in,
// so without that folder there is nothing to run.
const refuseWithoutFolder = (system: StartingSystem): number => {
  system.stderr.write(
    `${headlineOf("error", "The current folder no longer exists.", system.stderr.paint)}\nIt was deleted or moved after the shell went into it. Go to the folder of the app with \`cd\`, then run this again.\n`,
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
      ? refuseWithoutFolder(system)
      : await execute(invocation, { ...system, cwd });
  } catch (error) {
    system.stderr.write(describeBug(error, system.stderr.paint));
    return EXIT_ERROR;
  }
};

export { run };
