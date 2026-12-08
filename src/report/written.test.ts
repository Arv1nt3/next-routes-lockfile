import {
  BLOG_NOW,
  BLOG_WAS,
  DRIFT,
  LEGACY,
  PRICING,
} from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { ParsedLockfile } from "../core/lockfile.js";
import type { RouteDiff } from "../core/diff.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { exitCodeOf } from "./report.js";
import { writtenReport } from "./written.js";

vi.setConfig({ testTimeout: 1000 });

const NO_DIFF: RouteDiff = { added: [], changed: [], removed: [] };
const FOURTH_LINE = 4;

describe(writtenReport, () => {
  it("says that a new lockfile was written", () => {
    expect.hasAssertions();

    const report = writtenReport(SUBJECT, [PRICING, LEGACY]);

    expect(report).toMatchObject({
      accept: undefined,
      diff: NO_DIFF,
      headline: "Wrote next-routes.lock (2 routes). Commit it.",
      status: "ok",
    });
    expect(exitCodeOf(report)).toBe(0);
  });

  it("says that a lockfile was already up to date", () => {
    expect.hasAssertions();

    const before: ParsedLockfile = { ok: true, routes: [PRICING] };

    expect(writtenReport(SUBJECT, [PRICING], before)).toMatchObject({
      diff: NO_DIFF,
      headline: "next-routes.lock is already up to date (1 route).",
      status: "ok",
    });
  });

  it("says what changed in a lockfile that was updated", () => {
    expect.hasAssertions();

    const before: ParsedLockfile = { ok: true, routes: [BLOG_WAS, LEGACY] };

    expect(writtenReport(SUBJECT, [BLOG_NOW, PRICING], before)).toMatchObject({
      diff: DRIFT,
      findings: [],
      headline: "Updated next-routes.lock with 3 changes. Commit it.",
      status: "ok",
    });
  });

  it("counts a single change as one", () => {
    expect.hasAssertions();

    const before: ParsedLockfile = { ok: true, routes: [BLOG_WAS] };

    expect(writtenReport(SUBJECT, [BLOG_NOW], before).headline).toBe(
      "Updated next-routes.lock with 1 change. Commit it.",
    );
  });
});

describe("writtenReport for a lockfile that could not be read", () => {
  it("says that the lockfile was written again", () => {
    expect.hasAssertions();

    const before: ParsedLockfile = {
      ok: false,
      problem: { line: FOURTH_LINE, newerFormat: false, reason: "unreadable" },
    };
    const report = writtenReport(SUBJECT, [PRICING, LEGACY], before);

    expect(report).toMatchObject({
      accept: undefined,
      diff: NO_DIFF,
      headline:
        "Wrote next-routes.lock again (2 routes), because its line 4 could not be read. Commit it.",
      status: "ok",
    });
    expect(exitCodeOf(report)).toBe(0);
  });
});
