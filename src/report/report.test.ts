import {
  BLOG_NOW,
  BLOG_WAS,
  DRIFT,
  DRIFT_HEADLINE,
  DRIFT_REPORT,
  LEGACY,
  LOCKED_TEXT,
  PRICING,
} from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import {
  driftReport,
  exitCodeOf,
  failureReport,
  matchReport,
  missingReport,
  unreadableReport,
} from "./report.js";
import type { Route } from "../core/lockfile.js";
import type { RouteDiff } from "../core/diff.js";
import { SUBJECT } from "../build/project.fixtures.js";

vi.setConfig({ testTimeout: 1000 });

// A route as the lockfile has it and as the build has it.
interface PathsCase {
  readonly name: string;
  readonly now: Route;
  readonly was: Route;
}

const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
const ONE_ROUTE = 1;
const TWO_ROUTES = 2;
const THREE_PATHS = 3;
const SECOND_LINE = 2;
const THIRD_LINE = 3;
const SEVENTH_LINE = 7;
const NO_DIFF: RouteDiff = { added: [], changed: [], removed: [] };

describe(matchReport, () => {
  it("says that the lockfile matches and how many routes it has", () => {
    expect.hasAssertions();

    const report = matchReport(SUBJECT, TWO_ROUTES);

    expect(report).toStrictEqual({
      accept: undefined,
      agentNote: undefined,
      command: "check",
      detail: undefined,
      diff: NO_DIFF,
      findings: [],
      headline: "next-routes.lock matches this build (2 routes).",
      lockfile: "next-routes.lock",
      status: "ok",
    });
    expect(exitCodeOf(report)).toBe(0);
  });

  it("counts a single route in the singular", () => {
    expect.hasAssertions();

    expect(matchReport(SUBJECT, ONE_ROUTE).headline).toBe(
      "next-routes.lock matches this build (1 route).",
    );
  });
});

describe(driftReport, () => {
  it("says how many routes differ, why it matters and how to accept it", () => {
    expect.hasAssertions();

    expect(DRIFT_REPORT).toMatchObject({
      accept: "npx next-routes-lockfile update",
      diff: DRIFT,
      headline: DRIFT_HEADLINE,
      status: "drift",
    });
    // Every kind of change that the lockfile records.
    expect(DRIFT_REPORT.detail).toContain(
      "How a route renders decides how fast it is, how fresh its data is and what it\ncosts to serve. Its mode (static, isr, ppr or dynamic), how often it is\nrevalidated and how many of its paths are prerendered can each change with a\nsmall edit to the route or to a layout above it.",
    );
    // Two paragraphs: why it matters, then how to accept it.
    expect(DRIFT_REPORT.detail).toMatch(
      /so it has to be recorded\.\n\nIf this change is intended, record it and commit the lockfile:$/u,
    );
    expect(DRIFT_REPORT.detail).not.toContain("paths=*");
    expect(exitCodeOf(DRIFT_REPORT)).toBe(EXIT_DIFFERENT);
  });

  it("tells a coding agent not to accept the change just to pass", () => {
    expect.hasAssertions();

    expect(DRIFT_REPORT.agentNote).toMatch(
      /^For a coding agent: do not run this command only to make the check pass\./u,
    );
  });

  it("counts a single route in the singular", () => {
    expect.hasAssertions();

    const diff = { ...NO_DIFF, added: [PRICING] };

    expect(driftReport(SUBJECT, diff, LOCKED_TEXT).headline).toBe(
      "next-routes.lock does not match this build: 1 route differs.",
    );
  });
});

// What a drift report says beyond its headline when one route changed.
const detailOf = (was: Route, now: Route): string | undefined =>
  driftReport(SUBJECT, { ...NO_DIFF, changed: [{ now, was }] }, LOCKED_TEXT)
    .detail;

describe("driftReport of another number of paths", () => {
  it("says how to leave the number open when nothing else differs", () => {
    expect.hasAssertions();

    const detail = detailOf(BLOG_WAS, { ...BLOG_WAS, paths: THREE_PATHS });

    expect(detail).toContain("write `paths=*`\non its line of the lockfile");
    // The command that accepts the change still follows the last line.
    expect(detail).toMatch(/record it and commit the lockfile:$/u);
  });

  it("says so for one such route among others that differ in more", () => {
    expect.hasAssertions();

    const changed = [
      { now: BLOG_NOW, was: BLOG_WAS },
      { now: { ...BLOG_WAS, paths: THREE_PATHS }, was: BLOG_WAS },
    ];
    const report = driftReport(SUBJECT, { ...NO_DIFF, changed }, LOCKED_TEXT);

    expect(report.detail).toContain("write `paths=*`");
  });

  it.each<PathsCase>([
    {
      name: "the mode differs as well",
      now: { ...PRICING, paths: THREE_PATHS, route: BLOG_WAS.route },
      was: BLOG_WAS,
    },
    {
      name: "the build has no paths for the route",
      now: { ...BLOG_WAS, paths: undefined },
      was: BLOG_WAS,
    },
    {
      name: "the lockfile has no paths for the route",
      now: BLOG_WAS,
      was: { ...BLOG_WAS, paths: undefined },
    },
  ])("does not say so when $name", ({ now, was }) => {
    expect.hasAssertions();

    expect(detailOf(was, now)).not.toContain("paths=*");
  });
});

describe("driftReport findings", () => {
  it("points at the line that records each route, where there is one", () => {
    expect.hasAssertions();

    expect(DRIFT_REPORT.findings).toStrictEqual([
      {
        line: SECOND_LINE,
        message:
          '/blog/[slug] is recorded as "isr revalidate=300 paths=2" and now renders as "dynamic".',
        title: "Route renders differently",
      },
      {
        line: undefined,
        message: '/pricing renders as "static" and is not recorded yet.',
        title: "Route added",
      },
      {
        line: THIRD_LINE,
        message:
          '/legacy is recorded as "static", but the build no longer has it.',
        title: "Route removed",
      },
    ]);
  });

  it("tells a route from a longer route that starts the same way", () => {
    expect.hasAssertions();

    const lockedText = "# header\n/legacy/old static\n/legacy static\n";
    const diff = { ...NO_DIFF, removed: [LEGACY] };

    expect(driftReport(SUBJECT, diff, lockedText).findings).toMatchObject([
      { line: THIRD_LINE },
    ]);
  });

  it("finds lines in a lockfile with Windows line endings", () => {
    expect.hasAssertions();

    const lockedText = LOCKED_TEXT.replaceAll("\n", "\r\n");
    const diff = { ...NO_DIFF, changed: [{ now: BLOG_NOW, was: BLOG_WAS }] };

    expect(driftReport(SUBJECT, diff, lockedText).findings).toMatchObject([
      { line: SECOND_LINE },
    ]);
  });
});

describe(missingReport, () => {
  it("says that there is no lockfile yet and how to create it", () => {
    expect.hasAssertions();

    const report = missingReport(SUBJECT);

    expect(report).toMatchObject({
      accept: "npx next-routes-lockfile update",
      headline: "next-routes.lock does not exist yet.",
      status: "missing",
    });
    expect(report.detail).toContain("Create it and commit it");
    expect(exitCodeOf(report)).toBe(EXIT_DIFFERENT);
  });
});

describe(unreadableReport, () => {
  it("names the line that cannot be read and how to repair the file", () => {
    expect.hasAssertions();

    const problem = {
      line: SEVENTH_LINE,
      newerFormat: false,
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

  it("offers no command that would write over a file of a newer format", () => {
    expect.hasAssertions();

    const problem = {
      line: 1,
      newerFormat: true,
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
});

describe(failureReport, () => {
  it("reports a run that could not tell as an error", () => {
    expect.hasAssertions();

    const failure = { detail: "Fix the build.", headline: "The build failed." };
    const report = failureReport(SUBJECT, failure);

    expect(report).toMatchObject({
      accept: undefined,
      detail: "Fix the build.",
      headline: "The build failed.",
      status: "error",
    });
    expect(exitCodeOf(report)).toBe(EXIT_ERROR);
  });
});
