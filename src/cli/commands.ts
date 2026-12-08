import type { Report, Subject } from "../report/report.js";
import { countDifferences, diffRoutes, keepOpenPaths } from "../core/diff.js";
import {
  driftReport,
  matchReport,
  missingReport,
  unreadableReport,
  writtenReport,
} from "../report/report.js";
import { parseLockfile, serializeLockfile } from "../core/lockfile.js";
import { readTextIfPresent, toPosix } from "../shared/files.js";
import type { Recording } from "../build/record-build.js";
import type { Route } from "../core/lockfile.js";
import type { RunRequest } from "./args.js";
import type { System } from "./system.js";
import fs from "node:fs/promises";
import path from "node:path";
import { runnerOf } from "./package-manager.js";

/** The app and the lockfile that one run works on. */
interface Target {
  /** Absolute path of the lockfile. */
  readonly file: string;
  /** Absolute path of the app. */
  readonly projectDir: string;
  readonly subject: Subject;
}

/** Where a command line was run. */
type Place = Pick<System, "cwd" | "environment">;

const LOCKFILE_NAME = "next-routes.lock";
const WHITESPACE = /\s/u;

const quote = (word: string): string =>
  WHITESPACE.test(word) ? JSON.stringify(word) : word;

// The command that records the routes of the same app, built the same way,
// as this person runs commands.
const acceptCommandOf = (request: RunRequest, runner: string): string =>
  [
    `${runner} next-routes-lockfile update`,
    ...(request.dir === undefined ? [] : ["--dir", quote(request.dir)]),
    ...(request.build.length > 0 ? ["--", ...request.build] : []),
  ].join(" ");

/**
 * Works out which app and which lockfile a request is about.
 * @param request - What the command line asked for.
 * @param place - The folder the command line was run in, and its environment.
 * @returns The target. Its lockfile lives in the folder of the app, next to
 *   the package.json.
 */
const targetOf = (request: RunRequest, place: Place): Target => {
  const { cwd } = place;
  const projectDir = path.resolve(cwd, request.dir ?? "");
  const file = path.join(projectDir, LOCKFILE_NAME);
  return {
    file,
    projectDir,
    subject: {
      accept: acceptCommandOf(request, runnerOf(place.environment)),
      command: request.command,
      lockfile: toPosix(path.relative(cwd, file)),
    },
  };
};

/**
 * Compares the routes of a build with the lockfile.
 * @param target - The lockfile to compare with.
 * @param recording - The routes of the build.
 * @returns What the comparison found.
 */
const check = async (target: Target, recording: Recording): Promise<Report> => {
  const lockedText = await readTextIfPresent(target.file);
  if (lockedText === undefined) {
    return missingReport(target.subject);
  }
  const locked = parseLockfile(lockedText);
  if (!locked.ok) {
    return unreadableReport(target.subject, locked.problem);
  }
  const diff = diffRoutes(locked.routes, recording.routes);
  return countDifferences(diff) === 0
    ? matchReport(target.subject, recording.routes.length)
    : driftReport(target.subject, diff, lockedText);
};

// A lockfile that is not there, or that cannot be read, gives nothing to
// compare with. Writing it again is how such a file gets repaired.
const lockedRoutesOf = (
  text: string | undefined,
): readonly Route[] | undefined => {
  const parsed = text === undefined ? undefined : parseLockfile(text);
  return parsed?.ok === true ? parsed.routes : undefined;
};

/**
 * Writes the routes of a build to the lockfile.
 * @param target - The lockfile to write.
 * @param recording - The routes of the build.
 * @returns What was written, and how it differs from what was there.
 */
const update = async (
  target: Target,
  recording: Recording,
): Promise<Report> => {
  const locked = lockedRoutesOf(await readTextIfPresent(target.file));
  // A person wrote `paths=*` on a line, so writing the file again keeps it.
  const routes = keepOpenPaths(locked ?? [], recording.routes);
  await fs.writeFile(target.file, serializeLockfile(routes));
  return writtenReport(
    target.subject,
    routes,
    locked === undefined ? undefined : diffRoutes(locked, routes),
  );
};

export { check, targetOf, update };
export type { Place, Target };
