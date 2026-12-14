import { check, update } from "./commands.js";
import type { Report } from "../report/report.js";
import type { RunRequest } from "./args.js";
import type { System } from "./system.js";
import type { Target } from "./target.js";
import { failureReport } from "../report/report.js";
import { planBuild } from "../build/plan-build.js";
import { readLockfile } from "./lockfile-access.js";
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
  const plan = await planBuild({
    command: request.build,
    cwd: system.cwd,
    platform: system.platform,
    projectDir: target.projectDir,
    rerun: rerunOf(request, system),
  });
  if (!plan.ok) {
    return failureReport(target.subject, plan.failure);
  }
  // A build script can create or edit the lockfile, even make it match the
  // new routes. Neither check nor update should accept that as its input.
  const baseline = await readLockfile(target);
  if (!baseline.ok) {
    return failureReport(target.subject, baseline.failure);
  }
  const recording = await recordBuild(plan.value, {
    build: system.build,
    environment: system.environment,
    projectDir: target.projectDir,
  });
  if (!recording.ok) {
    return failureReport(target.subject, recording.failure);
  }
  return request.command === "check"
    ? check(target, recording.value, baseline)
    : update(target, recording.value, baseline);
};

export { examine };
