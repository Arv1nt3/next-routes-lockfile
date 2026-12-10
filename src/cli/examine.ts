import { check, update } from "./commands.js";
import type { Report } from "../report/report.js";
import type { RunRequest } from "./args.js";
import type { System } from "./system.js";
import type { Target } from "./target.js";
import { failureReport } from "../report/report.js";
import { planBuild } from "../build/plan-build.js";
import { recordBuild } from "../build/record-build.js";
import { rerunOf } from "./accept-command.js";

/**
 * Builds an app and compares its routes with the lockfile, or records them.
 * @param request - What the command line asked for.
 * @param target - The app and its lockfile.
 * @param system - What the command line touches outside itself.
 * @returns The report of the run. A build that cannot start, fails or does
 *   not report its routes gives a report too, not an error.
 */
const examine = async (
  request: RunRequest,
  target: Target,
  system: System,
): Promise<Report> => {
  const { projectDir } = target;
  const plan = await planBuild({
    command: request.build,
    cwd: system.cwd,
    platform: system.platform,
    projectDir,
    rerun: rerunOf(request, system),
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

export { examine };
