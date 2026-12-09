import { describe, expect, it, vi } from "vitest";
import type { LockfileProblem } from "../core/lockfile.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { exitCodeOf } from "./report.js";
import { unreadableReport } from "./unreadable.js";

vi.setConfig({ testTimeout: 1000 });

const EXIT_ERROR = 2;
const SEVENTH_LINE = 7;

describe(unreadableReport, () => {
  it("names the line that cannot be read and how to repair the file", () => {
    expect.hasAssertions();

    const problem: LockfileProblem = {
      kind: "content",
      line: SEVENTH_LINE,
      reason: 'expected "<route> <mode>"',
    };
    const report = unreadableReport(SUBJECT, problem);

    expect(report).toMatchObject({
      accept: "npx next-routes-lockfile update",
      detail: "Fix that line, or write the file again:",
      findings: [
        {
          line: SEVENTH_LINE,
          message: 'expected "<route> <mode>"',
          title: "Unreadable lockfile",
        },
      ],
      headline: 'Cannot read next-routes.lock:7: expected "<route> <mode>".',
      status: "error",
    });
    expect(exitCodeOf(report)).toBe(EXIT_ERROR);
  });
});

describe("unreadableReport of a file that must not be written over", () => {
  it("offers no command that would write over a file of a newer format", () => {
    expect.hasAssertions();

    const problem: LockfileProblem = {
      kind: "format",
      line: 1,
      reason: 'unsupported lockfile format "2"',
    };
    const report = unreadableReport(SUBJECT, problem);

    expect(report).toMatchObject({
      accept: undefined,
      detail:
        "A newer version of next-routes-lockfile wrote this file, and this version\ncannot read it. Install the newest version, then run this again. This is the\ncommand for npm; with another package manager, add the same package:\n\n    npm install --save-dev next-routes-lockfile@latest\n\nWith the action of next-routes-lockfile in GitHub Actions, raise the version\nin its `uses:` line, or in its `package` input if the workflow sets one.",
      headline:
        'Cannot read next-routes.lock:1: unsupported lockfile format "2".',
      status: "error",
    });
    expect(exitCodeOf(report)).toBe(EXIT_ERROR);
  });

  it("offers no command that would write over a file in another encoding", () => {
    expect.hasAssertions();

    const problem: LockfileProblem = {
      kind: "encoding",
      line: 1,
      reason: "the file is not UTF-8 text",
    };
    const report = unreadableReport(SUBJECT, problem);

    expect(report).toMatchObject({
      accept: undefined,
      detail:
        "The file is left as it is, since it may be a lockfile that an editor saved in\nanother encoding. Save it as UTF-8 text without NUL characters, then run this\nagain.",
      status: "error",
    });
  });
});
