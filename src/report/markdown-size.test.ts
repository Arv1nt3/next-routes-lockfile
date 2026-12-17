import { describe, expect, it, vi } from "vitest";
import { driftReport, failureReport } from "./report.js";
import { Buffer } from "node:buffer";
import type { Report } from "./report.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { routeOf } from "../core/classify.fixtures.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 5000 });

const AT_ROOT = { file: "next-routes.lock", folder: "" };
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;
const TABLE_HEAD =
  "| Change | Route | Recorded | This build |\n| --- | --- | --- | --- |";
const LINE_BREAK = 1;
const SECTION_BREAK = 2;
const THREE_ROWS = 3;
// A route long enough that its row takes more room than the note of what a
// report leaves out.
const LONG_NAME = 150;
const ONE_READ = 1;
const TWO_READS = 2;
// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;

const sizeOf = (text: string): number => Buffer.byteLength(text);

const rowOf = (route: string): string =>
  `| added | <code>${route}</code> |  | <code>static</code> |`;

const noteOf = (routes: string): string =>
  `This report is too long for GitHub, so it leaves out ${routes}. The output of the command lists every route that differs.`;

const reportOfAdded = (routes: readonly string[]): Report =>
  driftReport(
    SUBJECT,
    {
      added: routes.map((route) => routeOf(route, "static")),
      changed: [],
      removed: [],
    },
    "",
  );

// Three routes whose rows have the same size: shorter than the note in one
// report, longer in the other.
const SHORT_ROUTES = ["/a", "/b", "/c"];
const LONG_ROUTES = SHORT_ROUTES.map((route) => route + "x".repeat(LONG_NAME));
const SHORT = reportOfAdded(SHORT_ROUTES);
const LONG = reportOfAdded(LONG_ROUTES);
const [FIRST = "", SECOND = "", THIRD = ""] = LONG_ROUTES;
const ROW_SIZE = sizeOf(rowOf(FIRST)) + LINE_BREAK;

// Every row, without the prompt: the whole report less one byte.
const completeOf = (report: Report): string =>
  summarize(
    report,
    AT_ROOT,
    sizeOf(summarize(report, AT_ROOT, ROOMY)) - LINE_BREAK,
  );

const COMPLETE = completeOf(LONG);
// Two rows, and a note in place of the third.
const ROOM_FOR_TWO =
  sizeOf(COMPLETE) - ROW_SIZE + SECTION_BREAK + sizeOf(noteOf("1 route"));
// No table, and a note in its place.
const ROOM_FOR_NONE =
  sizeOf(COMPLETE) -
  sizeOf(TABLE_HEAD) -
  THREE_ROWS * ROW_SIZE +
  sizeOf(noteOf("3 routes"));

describe("summarize for a place that takes only so much", () => {
  it("gives the whole report when it is exactly as long as allowed", () => {
    expect.hasAssertions();

    const whole = summarize(SHORT, AT_ROOT, ROOMY);

    expect(whole).toContain("<summary>Prompt for a coding agent</summary>");
    expect(summarize(SHORT, AT_ROOT, sizeOf(whole))).toBe(whole);
  });

  it("leaves out the prompt first", () => {
    expect.hasAssertions();

    expect(COMPLETE).not.toContain("Prompt for a coding agent");
    expect(COMPLETE).not.toContain("too long");
    expect(COMPLETE).toContain(
      [TABLE_HEAD, rowOf(FIRST), rowOf(SECOND), rowOf(THIRD)].join("\n"),
    );
  });

  it("gives every row where one row less and the note would not fit", () => {
    expect.hasAssertions();

    const complete = completeOf(SHORT);

    expect(summarize(SHORT, AT_ROOT, sizeOf(complete))).toBe(complete);
  });

  it("then shows the rows that fit and says how many it left out", () => {
    expect.hasAssertions();

    const summary = summarize(LONG, AT_ROOT, ROOM_FOR_TWO);

    expect(sizeOf(summary)).toBe(ROOM_FOR_TWO);
    expect(summary).toContain(
      `${[TABLE_HEAD, rowOf(FIRST), rowOf(SECOND)].join("\n")}\n\n${noteOf("1 route")}\n\n`,
    );
  });

  it("leaves out a row that is one byte too long", () => {
    expect.hasAssertions();

    const summary = summarize(LONG, AT_ROOT, ROOM_FOR_TWO - LINE_BREAK);

    expect(summary).toContain(
      `${[TABLE_HEAD, rowOf(FIRST)].join("\n")}\n\n${noteOf("2 routes")}\n\n`,
    );
    expect(summary).not.toContain(rowOf(SECOND));
  });

  it("shows no table when not one row fits", () => {
    expect.hasAssertions();

    const summary = summarize(LONG, AT_ROOT, ROOM_FOR_NONE);

    expect(sizeOf(summary)).toBe(ROOM_FOR_NONE);
    expect(summary).toContain(noteOf("3 routes"));
    expect(summary).not.toContain("| Change |");
    expect(summary).toContain("```sh\nnpx next-routes-lockfile update\n```");
  });
});

describe("summarize when the parts that are always shown do not fit", () => {
  const failure = failureReport(SUBJECT, {
    detail: "x".repeat(COMMENT_ROOM),
    headline: "The build failed.",
  });
  const named =
    "### next-routes-lockfile: <code>next-routes&#46;lock</code>\n\n**✗ The build failed&#46;**\n\nThis report is too long for GitHub. The output of the command has all of it.\n\n";

  it("keeps the headline and says where to read the rest", () => {
    expect.hasAssertions();

    expect(summarize(failure, AT_ROOT, COMMENT_ROOM)).toBe(named);
    expect(summarize(failure, AT_ROOT, sizeOf(named))).toBe(named);
  });

  it("leaves out a headline and a path that are too long too", () => {
    expect.hasAssertions();

    expect(summarize(failure, AT_ROOT, sizeOf(named) - LINE_BREAK)).toBe(
      "### next-routes-lockfile\n\n**✗ This report is too long for GitHub&#46; The output of the command has all of it&#46;**\n\n",
    );
  });

  it("drops the rows of a report whose table cannot fit at all", () => {
    expect.hasAssertions();

    const summary = summarize(LONG, AT_ROOT, ROOM_FOR_NONE - LINE_BREAK);

    expect(summary).toContain("This report is too long for GitHub.");
    expect(summary).not.toContain(noteOf("3 routes"));
  });

  it("is never longer than its room when its shortest form fits", () => {
    expect.hasAssertions();

    const shortest = sizeOf(summarize(LONG, AT_ROOT, 0));
    const rooms = Array.from(
      { length: sizeOf(summarize(LONG, AT_ROOT, ROOMY)) - shortest },
      (_unused, index) => shortest + index,
    );

    expect(
      rooms.filter((room) => sizeOf(summarize(LONG, AT_ROOT, room)) > room),
    ).toStrictEqual([]);
  });
});

describe("summarize of a report too long for its prompt", () => {
  it("skips measuring a prompt when the table alone is too large", () => {
    expect.hasAssertions();

    const segment = vi.spyOn(Intl.Segmenter.prototype, "segment");
    try {
      const summary = summarize(LONG, AT_ROOT, ROOM_FOR_TWO);

      expect(summary).toContain(noteOf("1 route"));
      expect(segment).not.toHaveBeenCalled();
    } finally {
      segment.mockRestore();
    }
  });

  it("writes the row of each route once", () => {
    expect.hasAssertions();

    let reads = 0;
    const counted = {
      ...routeOf("/one", "static"),
      get route(): string {
        reads += ONE_READ;
        return "/one";
      },
    };
    const report = driftReport(
      SUBJECT,
      { added: [counted], changed: [], removed: [] },
      "",
    );
    const room = sizeOf(completeOf(report));
    reads = 0;
    summarize(report, AT_ROOT, room);

    // Once for the row, once for the prompt.
    expect(reads).toBe(TWO_READS);
  });
});
