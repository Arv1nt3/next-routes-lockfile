import {
  MINIMUM_NEXT_VERSION,
  knownFailureOf,
  locateNext,
  supportsAdapters,
} from "./next-install.js";
import { commandLineOf, commandTextOf } from "../shared/shell.js";
import { execPath, platform } from "node:process";
import { failed, succeeded } from "./attempt.js";
import type { Attempt } from "./attempt.js";
import type { BuildCommand } from "./run-build.js";
import type { NextInstall } from "./next-install.js";
import { isDirectory } from "../shared/files.js";
import { messageOf } from "../shared/errors.js";

/** The app to build, and how the user asked to build it. */
interface BuildSubject {
  /** The build command given on the command line; empty for `next build`. */
  readonly command: readonly string[];
  /** Where the command line was run. */
  readonly cwd: string;
  /** Absolute path of the app. */
  readonly projectDir: string;
}

/** How an app is built, and what is known about the Next.js that builds it. */
interface BuildPlan {
  readonly command: BuildCommand;
  /**
   * A failure that the Next.js of the app is known for, to name when the
   * build fails. Undefined when it has none, and when only the build command
   * of the user can tell which Next.js builds the app.
   */
  readonly knownFailure: string | undefined;
}

// A shell runs the command, as the user's own terminal would. It starts where
// the user is, which is where a command like `npm run build` belongs.
const customBuildOf = (subject: BuildSubject): BuildCommand => ({
  arguments: [],
  cwd: subject.cwd,
  file: commandLineOf(subject.command, platform),
  shell: true,
  text: commandTextOf(subject.command),
});

// Runs the `next` script of the app with the Node.js that runs this command
// line, which works the same on every system and needs no shell.
const nextBuildOf = (
  projectDir: string,
  install: NextInstall | undefined,
): Attempt<BuildCommand> =>
  install === undefined
    ? failed(
        `Next.js is not installed in ${projectDir}.`,
        "Install the dependencies of the app first, for example with `npm install`, or give the folder of the app with `--dir`.",
      )
    : succeeded({
        arguments: [install.bin, "build"],
        cwd: projectDir,
        file: execPath,
        shell: false,
        text: "next build",
      });

const BROKEN_NEXT_DETAIL =
  "Reinstall the dependencies of the app, for example with `npm ci`, then run this again.";

// A Next.js that is there and cannot be read, such as one left half installed,
// is a state of the app to report, not an error of this command.
const findNext = async (
  projectDir: string,
): Promise<Attempt<NextInstall | undefined>> => {
  try {
    return succeeded(await locateNext(projectDir));
  } catch (error) {
    return failed(messageOf(error), BROKEN_NEXT_DETAIL);
  }
};

// A folder that is there and cannot be looked at is a state of the machine to
// report with the reason the system gives, not an error of this command.
const checkFolder = async (projectDir: string): Promise<Attempt<string>> => {
  try {
    return (await isDirectory(projectDir))
      ? succeeded(projectDir)
      : failed(
          `${projectDir} is not a folder.`,
          "Give the folder of the Next.js app with `--dir`.",
        );
  } catch (error) {
    return failed(
      `Cannot look at the folder ${projectDir}: ${messageOf(error)}.`,
      "Let the user that runs this command open the folder and the folders above it, or give another folder with `--dir`.",
    );
  }
};

const tooOld = (version: string): Attempt<never> =>
  failed(
    `This app uses Next.js ${version}, and next-routes-lockfile needs ${MINIMUM_NEXT_VERSION} or newer.`,
    `Older versions do not report how their routes render. Upgrade Next.js to ${MINIMUM_NEXT_VERSION} or newer, for example with \`npm install next@latest\`, then run this again.`,
  );

// The Next.js of the app, once it is one that this tool works with. An app
// may have none that can be found from its folder: a build command of the
// user then finds it by itself.
const usableNextOf = async (
  projectDir: string,
): Promise<Attempt<NextInstall | undefined>> => {
  const found = await findNext(projectDir);
  const version = found.ok ? found.value?.version : undefined;
  return version === undefined || supportsAdapters(version)
    ? found
    : tooOld(version);
};

/**
 * Works out the process that builds an app, after checking that the app can
 * be built at all.
 * @param subject - The app and the build command the user asked for.
 * @returns The process to start with what is known about its Next.js, or
 *   why the build cannot run.
 */
const planBuild = async (
  subject: BuildSubject,
): Promise<Attempt<BuildPlan>> => {
  const { projectDir } = subject;
  const folder = await checkFolder(projectDir);
  if (!folder.ok) {
    return folder;
  }
  const next = await usableNextOf(projectDir);
  if (!next.ok) {
    return next;
  }
  const install = next.value;
  const command =
    subject.command.length > 0
      ? succeeded(customBuildOf(subject))
      : nextBuildOf(projectDir, install);
  return command.ok
    ? succeeded({
        command: command.value,
        knownFailure:
          install === undefined ? undefined : knownFailureOf(install.version),
      })
    : command;
};

export { planBuild };
export type { BuildPlan };
