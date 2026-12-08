import type { Finding, Report } from "./report.js";
import type { RouteDiff } from "../core/diff.js";
import type { System } from "../cli/system.js";
import { describeRendering } from "../core/lockfile.js";
import fs from "node:fs/promises";
import { joinSections } from "./render.js";
import path from "node:path";
import { toPosix } from "../shared/files.js";

const TABLE_HEAD =
  "| Change | Route | Recorded | This build |\n| --- | --- | --- | --- |";
const NOTHING = "";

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
      ? report.findings.map((finding) => annotationOf(finding, file))
      : [
          `::error title=next-routes-lockfile::${escapeMessage(report.headline)}`,
        ];
  return `${annotations.join("\n")}\n`;
};

const code = (text: string): string =>
  `\`${text.replaceAll("|", String.raw`\|`)}\``;

const row = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;

const tableOf = (diff: RouteDiff): string => {
  const rows = [
    ...diff.changed.map(({ now, was }) =>
      row([
        "changed",
        code(was.route),
        code(describeRendering(was)),
        code(describeRendering(now)),
      ]),
    ),
    ...diff.added.map((route) =>
      row([
        "added",
        code(route.route),
        NOTHING,
        code(describeRendering(route)),
      ]),
    ),
    ...diff.removed.map((route) =>
      row([
        "removed",
        code(route.route),
        code(describeRendering(route)),
        NOTHING,
      ]),
    ),
  ];
  return rows.length > 0 ? [TABLE_HEAD, ...rows].join("\n") : NOTHING;
};

/**
 * Renders a report as Markdown for the summary page of a GitHub Actions job.
 * @param report - The report.
 * @returns The Markdown to append to the summary.
 */
const summarize = (report: Report): string =>
  joinSections([
    "### next-routes-lockfile",
    report.headline,
    tableOf(report.diff),
    report.detail,
    report.accept === undefined
      ? undefined
      : `\`\`\`sh\n${report.accept}\n\`\`\``,
  ]);

/**
 * Shows a report in GitHub Actions: as annotations on the lockfile and on the
 * summary page of the job. Does nothing anywhere else.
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
  if (environment["GITHUB_ACTIONS"] === "true") {
    // GitHub resolves the file of an annotation from the root of the
    // repository, which is not where the command ran when a job sets a
    // working directory.
    const root = environment["GITHUB_WORKSPACE"] ?? system.cwd;
    const file = toPosix(path.relative(root, lockfile));
    system.stderr.write(annotate(report, file));
  }
  const summaryFile = environment["GITHUB_STEP_SUMMARY"];
  if (summaryFile !== undefined) {
    await fs.appendFile(summaryFile, summarize(report));
  }
};

export { annotate, publishToGitHub, summarize };
