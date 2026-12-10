import { ADAPTER_URL, LIMITATIONS_URL } from "../shared/links.js";
import { codeSpan, quoteBlock, visibly } from "../report/quoting.js";
import type { Attempt } from "./attempt.js";
import type { BuildExit } from "./run-build.js";
import type { BuildPlan } from "./plan-build.js";
import { defectOf } from "../report/render.js";
import { failed } from "./attempt.js";
import { reasonOf } from "../shared/errors.js";

const PARAGRAPH_BREAK = "\n\n";

const STATIC_EXPORT_DETAIL = `Its next.config sets \`output: "export"\`. Every route of a static export
is static, and Next.js already fails the build when one cannot be, so no
route can change how it renders and there is nothing to lock. Leave this app
out of the check.`;

// How the command ended, which is all there is to tell when the build
// printed nothing.
const endingOf = (exit: BuildExit): string =>
  typeof exit === "number"
    ? `exited with code ${String(exit)}`
    : `was stopped by the signal ${exit}`;

/**
 * Reports a build that failed. The build printed why, if it printed anything.
 * What it cannot say is that the same app builds without an adapter, which is
 * the case for some apps on every version of Next.js, and for a failure the
 * Next.js of the app is known for.
 * @param plan - The command that built the app, and what is known about the
 *   Next.js that builds it.
 * @param exit - How the command ended.
 * @returns The failed attempt.
 */
const buildFailed = <Value>(plan: BuildPlan, exit: BuildExit): Attempt<Value> =>
  failed(
    "The build failed, so its routes could not be recorded.",
    [
      `This command ${endingOf(exit)}:\n\n${quoteBlock(plan.command.text)}\n\nThe first error that the build printed says why, if it printed one. Fix the build and run this again. If the command passes when you run it yourself and fails again here, Next.js may be unable to build this app with an adapter attached, as happens with some apps: ${LIMITATIONS_URL}`,
      ...(plan.knownFailure === undefined ? [] : [plan.knownFailure]),
    ].join(PARAGRAPH_BREAK),
  );

/**
 * Reports a build command that could not even start, such as one whose shell
 * is missing. That says nothing about the app, and the system says why.
 * @param plan - The command that was to build the app.
 * @param error - What starting it failed with.
 * @returns The failed attempt.
 */
const notStarted = <Value>(plan: BuildPlan, error: unknown): Attempt<Value> =>
  failed(
    "The build command could not be started.",
    `Starting this command:\n\n${quoteBlock(plan.command.text)}\n\nfailed with this error:\n\n${quoteBlock(reasonOf(error))}\n\nCheck that its program, and the shell that runs a command line, can be started from here, then run this again.`,
  );

/**
 * Reports a failure inside the adapter. That is a defect of
 * next-routes-lockfile, not something the user did, so the message asks for a
 * report.
 * @param details - What the adapter wrote about the failure.
 * @returns The failed attempt.
 */
const recordingBug = <Value>(details: string): Attempt<Value> => ({
  failure: defectOf(
    "next-routes-lockfile could not record the routes of this build.",
    details,
  ),
  ok: false,
});

const LEAVE_IT_OUT = "Leave the option out of the build command.";

// What a build that leaves part of the app out would get wrong, and how to
// go on, by the option of `next build` that the adapter found.
const PARTIAL_BUILDS: Readonly<Record<string, string>> = {
  "--debug-build-paths": `It builds only the pages that the option names: the other routes would read as removed, and a lockfile written from such a build would let any change to them pass. ${LEAVE_IT_OUT}`,
  "--experimental-app-only": `It builds only the routes of the App Router: the routes of the Pages Router would read as removed, and a lockfile written from such a build would let any change to them pass. ${LEAVE_IT_OUT}`,
  "--experimental-build-mode compile":
    "It compiles the app and renders no route, so every route would read as rendered on request. Run this command on a step that renders them: a whole `next build`, or `next build --experimental-build-mode generate` once the compile step has run.",
};

/**
 * Reports a build that left part of the app out, whose routes are not those
 * of the app.
 * @param option - The option of `next build` that made it leave them out.
 * @returns The failed attempt.
 */
const partialBuild = <Value>(option: string): Attempt<Value> =>
  failed(
    "The build covered only part of the app, so its routes were not recorded.",
    `Next.js was started with ${codeSpan(option)}. ${PARTIAL_BUILDS[option] ?? LEAVE_IT_OUT}`,
  );

/**
 * Reports a static export, which has no routes that a lockfile can hold.
 * Saying so is better than a lockfile that records nothing.
 * @returns The failed attempt.
 */
const staticExport = <Value>(): Attempt<Value> =>
  failed(
    "This app is a static export, which has no routes to lock.",
    STATIC_EXPORT_DETAIL,
  );

/**
 * Reports a build command that built the app again after the build whose
 * routes were recorded, with nothing to record the later build. The routes
 * of the build that the command left are then unknown, and the earlier ones
 * may differ from them.
 * @param distDir - The build directory that both builds used.
 * @returns The failed attempt.
 */
const laterBuild = <Value>(distDir: string): Attempt<Value> =>
  failed(
    "The build command built the app again without recording its routes, so the routes of its last build are unknown.",
    `The build directory ${codeSpan(visibly(distDir))} holds a later build than the one whose routes were recorded. That later build ran without the adapter of next-routes-lockfile: its next.config may set an adapter of its own, which \`withRoutesLockfile\` wraps, or the command may have put back a build from a cache. Give this command a build command that builds the app once, or wrap that adapter: ${ADAPTER_URL}`,
  );

export {
  buildFailed,
  laterBuild,
  notStarted,
  partialBuild,
  recordingBug,
  staticExport,
};
