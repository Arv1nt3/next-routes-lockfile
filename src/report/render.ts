import type { Report } from "./report.js";
import type { RouteDiff } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";
import { inspect } from "node:util";

/** Where a defect of next-routes-lockfile is reported. */
const ISSUES_URL = "https://github.com/Arv1nt3/next-routes-lockfile/issues";

const JSON_FORMAT_VERSION = 1;
const JSON_INDENT = 2;
const SECTION_BREAK = "\n\n";

/**
 * Joins the parts of a message, leaving out the ones that are missing.
 * @param sections - The parts, in order.
 * @returns The parts with a blank line between them and a newline at the end.
 */
const joinSections = (sections: readonly (string | undefined)[]): string => {
  const present = sections.filter(
    (section) => section !== undefined && section !== "",
  );
  return `${present.join(SECTION_BREAK)}\n`;
};

const changeLines = (diff: RouteDiff): readonly string[] => [
  ...diff.changed.map(
    ({ now, was }) =>
      `  changed  ${was.route}: ${describeRendering(was)} -> ${describeRendering(now)}`,
  ),
  ...diff.added.map(
    (route) => `  added    ${route.route}: ${describeRendering(route)}`,
  ),
  ...diff.removed.map(
    (route) => `  removed  ${route.route}: ${describeRendering(route)}`,
  ),
];

/**
 * Renders a report for a person reading a terminal.
 * @param report - The report.
 * @returns The text to print.
 */
const renderText = (report: Report): string =>
  joinSections([
    report.headline,
    changeLines(report.diff).join("\n"),
    report.detail,
    report.accept === undefined ? undefined : `  ${report.accept}`,
  ]);

/**
 * Renders a report as JSON, for scripts and other tools.
 * @param report - The report.
 * @returns The JSON text to print.
 */
const renderJson = (report: Report): string => {
  const { diff } = report;
  const document = {
    accept: report.accept,
    added: diff.added.map((route) => ({
      now: describeRendering(route),
      route: route.route,
    })),
    changed: diff.changed.map(({ now, was }) => ({
      now: describeRendering(now),
      route: was.route,
      was: describeRendering(was),
    })),
    command: report.command,
    detail: report.detail,
    lockfile: report.lockfile,
    message: report.headline,
    removed: diff.removed.map((route) => ({
      route: route.route,
      was: describeRendering(route),
    })),
    status: report.status,
    version: JSON_FORMAT_VERSION,
  };
  return `${JSON.stringify(document, undefined, JSON_INDENT)}\n`;
};

/**
 * Describes an error that next-routes-lockfile did not expect.
 * @param error - What was thrown.
 * @returns The text to print.
 */
const describeBug = (error: unknown): string =>
  joinSections([
    `next-routes-lockfile ran into an unexpected error. Please report it at\n${ISSUES_URL} with the output below.`,
    inspect(error),
  ]);

export { ISSUES_URL, describeBug, joinSections, renderJson, renderText };
