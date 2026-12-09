import type { Finding, Report } from "./report.js";
import { sizeIfPresent, toPosix } from "../shared/files.js";
import { Buffer } from "node:buffer";
import type { Place } from "./markdown.js";
import type { System } from "../cli/system.js";
import fs from "node:fs/promises";
import path from "node:path";
import { reasonOf } from "../shared/errors.js";
import { settingOf } from "../shared/environment.js";
import { summarize } from "./markdown.js";

const NOTHING = "";
// GitHub takes 1024 KiB of summary from one step and drops all of it when it
// is longer. Every report of a step adds to the same file, so each one has to
// fit in what the reports before it left.
const SUMMARY_ROOM = 1_048_576;
const NO_ROOM_LEFT =
  "Could not add this report to the summary of the job: the reports before it in this step leave too little of the 1 MiB that GitHub takes from a step. Run each check in a step of its own.";

// GitHub reads a workflow command up to the end of the line, and splits its
// properties at `,` and `:`. These characters are sent in their escaped form.
const escapeMessage = (text: string): string =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

const escapeProperty = (text: string): string =>
  escapeMessage(text).replaceAll(":", "%3A").replaceAll(",", "%2C");

const placeOf = (finding: Finding, file: string): string => {
  const place = `file=${escapeProperty(file)}`;
  return finding.line === undefined
    ? place
    : `${place},line=${String(finding.line)}`;
};

const annotationOf = (finding: Finding, file: string): string =>
  `::error ${placeOf(finding, file)},title=${escapeProperty(finding.title)}::${escapeMessage(finding.message)}`;

// GitHub shows 10 error annotations of a step and drops the rest, so a change
// in a root layout would otherwise print thousands of lines for nothing. The
// last annotation that GitHub shows says what is left out, which is always
// two routes or more.
// https://github.com/actions/toolkit/blob/main/docs/problem-matchers.md#limitations
const ANNOTATION_ROOM = 10;
const ONE_FOR_THE_REST = 1;

const leftOutOf = (count: number, file: string): string =>
  `::error file=${escapeProperty(file)},title=More routes differ::${String(count)} more routes differ. GitHub shows only ${String(ANNOTATION_ROOM)} annotations of a step: the log of this step lists every route that differs, and so does the summary of the job when it has room for them.`;

const findingAnnotations = (
  findings: readonly Finding[],
  file: string,
): readonly string[] => {
  if (findings.length <= ANNOTATION_ROOM) {
    return findings.map((finding) => annotationOf(finding, file));
  }
  const shown = findings.slice(0, ANNOTATION_ROOM - ONE_FOR_THE_REST);
  return [
    ...shown.map((finding) => annotationOf(finding, file)),
    leftOutOf(findings.length - shown.length, file),
  ];
};

/**
 * Renders a report as GitHub Actions annotations, which GitHub shows on the
 * lines of the lockfile in a pull request.
 * @param report - The report.
 * @param file - Path of the lockfile inside the repository.
 * @returns Workflow commands to print, or nothing for a run that went well.
 */
const annotate = (report: Report, file: string): string => {
  if (report.status === "ok") {
    return NOTHING;
  }
  const annotations =
    report.findings.length > 0
      ? findingAnnotations(report.findings, file)
      : [
          `::error title=next-routes-lockfile::${escapeMessage(report.headline)}`,
        ];
  return `${annotations.join("\n")}\n`;
};

// A warning often ends with the words of an error, such as one of the file
// system, which has no full stop of its own.
const FULL_STOP = ".";
const asSentence = (text: string): string =>
  text.endsWith(FULL_STOP) ? text : `${text}${FULL_STOP}`;

/**
 * Writes a warning for the log of a GitHub Actions job. It is for what went
 * wrong beside the check itself, and never changes how the run ends.
 * @param text - What went wrong.
 * @returns The workflow command to print, which ends as a sentence.
 */
const warningOf = (text: string): string =>
  `::warning title=next-routes-lockfile::${escapeMessage(asSentence(text))}\n`;

/**
 * Gives the paths of a lockfile and of the folder the command ran in as
 * GitHub knows them: from the root of the repository. That is not where the
 * command ran when a job sets a working directory.
 * @param lockfile - Absolute path of the lockfile.
 * @param system - Where the command line runs.
 * @returns The paths inside the repository, with forward slashes.
 */
const repositoryPlaceOf = (
  lockfile: string,
  system: Pick<System, "cwd" | "environment">,
): Place => {
  const root = system.environment["GITHUB_WORKSPACE"] ?? system.cwd;
  return {
    file: toPosix(path.relative(root, lockfile)),
    folder: toPosix(path.relative(root, system.cwd)),
  };
};

// The check has its result by now, and the summary only shows it. A summary
// that cannot be written is a warning, so that the run still ends as the
// check did.
const addToSummary = async (
  summaryFile: string,
  markdownIn: (room: number) => string,
  system: System,
): Promise<void> => {
  try {
    const room = SUMMARY_ROOM - (await sizeIfPresent(summaryFile));
    const markdown = markdownIn(room);
    if (Buffer.byteLength(markdown) > room) {
      system.stderr.write(warningOf(NO_ROOM_LEFT));
      return;
    }
    await fs.appendFile(summaryFile, markdown);
  } catch (error) {
    system.stderr.write(
      warningOf(`Could not write the summary of the job. ${reasonOf(error)}`),
    );
  }
};

/**
 * Shows a report in GitHub Actions: as annotations on the lockfile when
 * `GITHUB_ACTIONS` is `true`, and on the summary page of the job when
 * `GITHUB_STEP_SUMMARY` names its file. Each is decided on its own, so a run
 * that sets only the second still writes the summary.
 * @param report - The report.
 * @param lockfile - Absolute path of the lockfile.
 * @param system - Where the command line runs.
 */
const publishToGitHub = async (
  report: Report,
  lockfile: string,
  system: System,
): Promise<void> => {
  const { environment } = system;
  const place = repositoryPlaceOf(lockfile, system);
  if (environment["GITHUB_ACTIONS"] === "true") {
    system.stderr.write(annotate(report, place.file));
  }
  const summaryFile = settingOf(environment, "GITHUB_STEP_SUMMARY");
  if (summaryFile !== undefined) {
    await addToSummary(
      summaryFile,
      (room) => summarize(report, place, room),
      system,
    );
  }
};

export { annotate, publishToGitHub, repositoryPlaceOf, warningOf };
