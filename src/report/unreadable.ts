import type { LockfileProblem, LockfileProblemKind } from "../core/lockfile.js";
import type { Report, Subject } from "./report.js";
import { lockfileIn, reportOf } from "./report.js";

const UNREADABLE_DETAIL = "Fix that line, or write the file again:";

// Writing the file again with this version would throw away what the newer
// one recorded, so the report offers no command that does.
// The report does not know the package manager that installed the package,
// so the command is the one for npm, and the text says so.
const NEWER_FORMAT_DETAIL = `A newer version of next-routes-lockfile wrote this file, and this version
cannot read it. Install the newest version, then run this again. This is the
command for npm; with another package manager, add the same package:

    npm install --save-dev next-routes-lockfile@latest

With the action of next-routes-lockfile in GitHub Actions, raise the version
in its \`uses:\` line, or in its \`package\` input if the workflow sets one.`;

// A file in another encoding may be a lockfile that an editor saved so, and
// writing it again would lose what it records, so no command is offered.
const ENCODING_DETAIL = `The file is left as it is, since it may be a lockfile that an editor saved in
another encoding. Save it as UTF-8 text without NUL characters, then run this
again.`;

const UNREADABLE_DETAILS: Readonly<Record<LockfileProblemKind, string>> = {
  conflict: `The file is unchanged. Fix unreadable rows and resolve any merge\nmarkers. Keep paths=* only on routes whose path count may change.\nReview those choices before running \`update\`.`,
  content: UNREADABLE_DETAIL,
  encoding: ENCODING_DETAIL,
  format: NEWER_FORMAT_DETAIL,
};

/**
 * Reports a lockfile that cannot be read.
 * @param subject - What the run is about.
 * @param problem - What is wrong with the file, and where.
 * @returns The report.
 */
const unreadableReport = (
  subject: Subject,
  problem: LockfileProblem,
): Report => ({
  ...reportOf(
    subject,
    "error",
    `Cannot read ${lockfileIn(subject)}:${String(problem.line)}: ${problem.reason}.`,
  ),
  accept:
    problem.kind === "content" || problem.kind === "conflict"
      ? subject.accept
      : undefined,
  detail: UNREADABLE_DETAILS[problem.kind],
  findings: [
    {
      line: problem.line,
      message: problem.reason,
      title: "Unreadable lockfile",
    },
  ],
});

export { unreadableReport };
