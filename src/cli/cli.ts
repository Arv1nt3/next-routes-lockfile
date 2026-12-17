import type { Failure, Report } from "../report/report.js";
import type { Invocation, RunRequest } from "./args.js";
import type { Output, StartingSystem, System } from "./system.js";
import { USAGE, parseInvocation } from "./args.js";
import {
  bugOf,
  describeBug,
  describeUsageError,
  outsideCheckout,
  renderJson,
  renderText,
} from "../report/render.js";
import {
  driftDetailOf,
  exitCodeOf,
  failureReport,
  lockfileIn,
} from "../report/report.js";
import { locationOf, publishToGitHub } from "../report/github.js";
import { targetOf, topicWithoutFolder } from "./target.js";
import type { Target } from "./target.js";
import { VERSION } from "./version.js";
import { commentOnPullRequest } from "../report/comment.js";
import { examine } from "./examine.js";
import { invocationOf } from "./accept-command.js";

const EXIT_OK = 0;
const EXIT_ERROR = 2;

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

// A default build can expose private paths and system diagnostics too.
// Keep operational failures in the step log. Bug reports already separate
// their private evidence, and lockfile findings point to a specific line.
const sharedFailure = (
  report: Report,
  custom: boolean,
  invocation: string,
): Report =>
  custom
    ? {
        ...report,
        detail:
          "Check the step log for private details, correct the problem, then run the same custom build command again.",
        headline: "The check with a custom build command could not finish.",
      }
    : {
        ...report,
        detail: `Read the first error in the step log. Fix the problem, then run \`${invocation} check\` from the app folder.`,
        headline: "The command could not verify the routes of this app.",
      };

const forGitHub = (
  report: Report,
  request: RunRequest,
  {
    invocation,
    privatePath,
  }: { readonly invocation: string; readonly privatePath: boolean },
): Report => {
  const custom = request.build.length > 0;
  if (
    report.status === "error" &&
    report.findings.length === 0 &&
    report.evidence === undefined
  ) {
    return sharedFailure(report, custom, invocation);
  }
  const external = privatePath || outsideCheckout(report.lockfile);
  const privateDir =
    external || (request.dir !== undefined && outsideCheckout(request.dir));
  if (report.accept === undefined || (!custom && !privateDir)) {
    return report;
  }
  const next = custom
    ? "Use the same custom build command as this job. Review the local check output before running the update command shown there."
    : `Review the local check output. To accept an intended change, run \`${invocation} update\` from the app folder.`;
  return {
    ...report,
    ...(external
      ? {
          headline: report.headline.replace(
            lockfileIn(report),
            "next-routes.lock",
          ),
          lockfile: "next-routes.lock",
        }
      : {}),
    accept: undefined,
    detail:
      report.status === "drift"
        ? driftDetailOf(report.diff, next)
        : [report.detail, next].join("\n\n"),
  };
};

const forShell = (report: Report, platform: string): Report =>
  platform === "win32" && report.accept !== undefined
    ? {
        ...report,
        detail: `${report.detail}\n\nUse PowerShell 7 to run this command.`,
        powerShell: true,
      }
    : report;

const execute = async (
  request: RunRequest,
  system: System,
): Promise<number> => {
  const target = targetOf(request, system);
  const report = await examineSafely(request, target, system);
  print(forShell(report, system.platform), request.json, system);
  const location = await locationOf(target.file, system);
  const shared = forShell(
    forGitHub(report, request, {
      invocation: invocationOf(system),
      privatePath: location.place.external === true,
    }),
    system.platform,
  );
  await publishToGitHub(shared, location, system);
  if (request.comment) {
    await commentOnPullRequest(shared, location.place, system);
  }
  return exitCodeOf(report);
};

// A build and its lockfile are found from the folder the command was run in,
// so without that folder there is nothing to run.
const refuseWithoutFolder = (
  request: RunRequest,
  why: Failure,
  system: StartingSystem,
): number => {
  print(failureReport(topicWithoutFolder(request), why), request.json, system);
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
        invocationOf(system),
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
    return typeof cwd === "string"
      ? await execute(invocation, { ...system, cwd })
      : refuseWithoutFolder(invocation, cwd, system);
  } catch (error) {
    system.stderr.write(describeBug(error, system.stderr.paint));
    return EXIT_ERROR;
  }
};

export { run };
