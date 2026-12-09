import { describe, expect, it, vi } from "vitest";
import { annotate } from "./github.js";
import { driftOfMany } from "./report.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

// GitHub shows this many error annotations of a step.
const SHOWN = 10;
// A drift of every route of a large app.
const MANY = 40_001;
const LAST = -1;
const ONE = 1;
// The annotations of a run end with a line break.
const END = "";

const added = (index: number): string =>
  `::error file=next-routes.lock,title=Route added::/added/${String(index)} renders as "static" and is not recorded yet.`;

const more = (count: string): string =>
  `::error file=next-routes.lock,title=More routes differ::${count} more routes differ. GitHub shows only 10 annotations of a step: the log of this step lists every route that differs, and so does the summary of the job when it has room for them.`;

const linesOf = (routes: number): readonly string[] =>
  annotate(driftOfMany(routes), "next-routes.lock").split("\n");

describe("annotate with more routes than GitHub shows", () => {
  it("annotates every route when there are as many as GitHub shows", () => {
    expect.hasAssertions();

    expect(linesOf(SHOWN)).toStrictEqual([
      ...Array.from({ length: SHOWN }, (_line, index) => added(index)),
      END,
    ]);
  });

  it("says in the last annotation how many routes it left out", () => {
    expect.hasAssertions();

    expect(linesOf(SHOWN + ONE)).toStrictEqual([
      ...Array.from({ length: SHOWN - ONE }, (_line, index) => added(index)),
      more("2"),
      END,
    ]);
  });

  it("keeps to what GitHub shows for a drift of every route", () => {
    expect.hasAssertions();

    const lines = linesOf(MANY);

    expect(lines).toHaveLength(SHOWN + ONE);
    expect(lines.at(LAST - ONE)).toBe(more("39992"));
  });
});
