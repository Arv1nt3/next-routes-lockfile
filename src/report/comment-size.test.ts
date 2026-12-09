import { describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import { SUBJECT } from "../build/project.fixtures.js";
import { commentThrough } from "./pull-request.fixtures.js";
import { failureReport } from "./report.js";
import { fakeGitHub } from "./comment.fixtures.js";
import { mixedDriftOf } from "./report.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;
// Enough routes of each kind for a report that is longer than that.
const MANY_ROUTES = 1000;
const LINE_BREAK = 1;
const ONE_ROW = 1;
const ROW = /^\| (?:changed|added|removed) \|/u;

const sizeOf = (text: string): number => Buffer.byteLength(text);

const indexesOf = (count: number): string[] =>
  Array.from({ length: count }, (_index, index) => String(index));

// The rows of the table of `mixedDriftOf(count)` in the order a report lists
// them, written here rather than taken from the code that writes them.
const rowsOf = (count: number): string[] => [
  ...indexesOf(count).map(
    (index) =>
      `| changed | <code>/changed/${index}</code> | <code>static</code> | <code>dynamic</code> |`,
  ),
  ...indexesOf(count).map(
    (index) =>
      `| added | <code>/added/${index}</code> |  | <code>static</code> |`,
  ),
  ...indexesOf(count).map(
    (index) =>
      `| removed | <code>/removed/${index}</code> | <code>static</code> |  |`,
  ),
];

const noteOf = (routes: number): string =>
  `This report is too long for GitHub, so it leaves out ${String(routes)} routes. The output of the command lists every route that differs.`;

const ROWS = rowsOf(MANY_ROUTES);

/** What a comment shows of the table, and what one row more would cost. */
interface Cut {
  /** How many routes the comment leaves out. */
  readonly left: number;
  /** The rows that the comment shows. */
  readonly shown: readonly string[];
  /** The size of the same comment with the next row too. */
  readonly withOneRowMore: number;
}

const cutOf = (comment: string): Cut => {
  const shown = comment.split("\n").filter((line) => ROW.test(line));
  const left = ROWS.length - shown.length;
  const next = ROWS.slice(shown.length, shown.length + ONE_ROW).join("");
  return {
    left,
    shown,
    // The note then leaves out one route less.
    withOneRowMore:
      sizeOf(comment) +
      sizeOf(next) +
      LINE_BREAK -
      sizeOf(noteOf(left)) +
      sizeOf(noteOf(left - ONE_ROW)),
  };
};

describe("commentOnPullRequest with more routes than a comment holds", () => {
  it("writes the first rows of the table, as many as fit with the mark of the comment", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(
      mixedDriftOf(MANY_ROUTES),
      github.call,
    );
    const comment = github.bodies().join("");
    const { left, shown, withOneRowMore } = cutOf(comment);

    expect(shown).toStrictEqual(ROWS.slice(0, shown.length));
    expect(comment).toContain(noteOf(left));
    expect(sizeOf(comment)).toBeLessThanOrEqual(COMMENT_ROOM);
    expect(withOneRowMore).toBeGreaterThan(COMMENT_ROOM);
    expect(recorded.errors()).toBe("");
  });

  it("keeps to that size when the details of a failure alone are longer", async () => {
    expect.hasAssertions();

    const report = failureReport(SUBJECT, {
      detail: "x".repeat(COMMENT_ROOM),
      headline: "The build failed.",
    });
    const github = fakeGitHub();
    await commentThrough(report, github.call);
    const comment = github.bodies().join("");

    expect(sizeOf(comment)).toBeLessThanOrEqual(COMMENT_ROOM);
    expect(comment).toContain(
      "**✗ The build failed&#46;**\n\nThis report is too long for GitHub. The output of the command has all of it.",
    );
  });
});
