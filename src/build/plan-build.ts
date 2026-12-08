import {
  MINIMUM_NEXT_VERSION,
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

/** The app to build, and how the user asked to build it. */
interface BuildSubject {
  /** The build command given on the command line; empty for `next build`. */
  readonly command: readonly string[];
  /** Where the command line was run. */
  readonly cwd: string;
  /** Absolute path of the app. */
  readonly projectDir: string;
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
        "Install the dependencies of the app first, or give its folder with `--dir`.",
      )
    : succeeded({
        arguments: [install.bin, "build"],
        cwd: projectDir,
        file: execPath,
        shell: false,
        text: "next build",
      });

/**
 * Works out the process that builds an app, after checking that the app can
 * be built at all.
 * @param subject - The app and the build command the user asked for.
 * @returns The process to start, or why the build cannot run.
 */
const planBuild = async (
  subject: BuildSubject,
): Promise<Attempt<BuildCommand>> => {
  const { projectDir } = subject;
  if (!(await isDirectory(projectDir))) {
    return failed(
      `${projectDir} is not a folder.`,
      "Give the folder of the Next.js app with `--dir`.",
    );
  }
  const install = await locateNext(projectDir);
  if (install !== undefined && !supportsAdapters(install.version)) {
    return failed(
      `This app uses Next.js ${install.version}, and next-routes-lockfile needs ${MINIMUM_NEXT_VERSION} or newer.`,
      `Older versions do not report how their routes render. Upgrade Next.js to ${MINIMUM_NEXT_VERSION} or newer, then run this again.`,
    );
  }
  return subject.command.length > 0
    ? succeeded(customBuildOf(subject))
    : nextBuildOf(projectDir, install);
};

export { planBuild };
