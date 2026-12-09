import { describe, expect, it, vi } from "vitest";
import { plainly, renderJson, renderPrompt, renderText } from "./render.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { annotate } from "./github.js";
import { driftReport } from "./report.js";
import { routeOf } from "../core/classify.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;

// Routes whose names hold a tab, a line break and the escape character that
// starts a colour on a terminal.
const TABBED = routeOf("/a\tb", "static");
const BROKEN = routeOf("/two\nlines", "static");
const ESCAPED = routeOf("/old\u001B[31m", "static");

const REPORT = driftReport(
  SUBJECT,
  {
    added: [BROKEN],
    changed: [{ now: { ...TABBED, mode: "dynamic" }, was: TABBED }],
    removed: [ESCAPED],
  },
  serializeLockfile([TABBED, ESCAPED]),
);

describe("a report on routes whose names hold control characters", () => {
  it("shows each on one line of the text, as the lockfile writes it", () => {
    expect.hasAssertions();

    expect(renderText(REPORT, plainly)).toContain(
      [
        "  ~ changed  /a%09b        static -> dynamic",
        "  + added    /two%0Alines  static",
        "  - removed  /old%1B[31m   static",
      ].join("\n"),
    );
  });

  it("shows them so in the prompt for a coding agent", () => {
    expect.hasAssertions();

    expect(renderPrompt(REPORT)).toContain("  + added    /two%0Alines  static");
  });
});

describe("a report for GitHub on routes whose names hold control characters", () => {
  it("shows them so in the table of the job summary", () => {
    expect.hasAssertions();

    const summary = summarize(
      REPORT,
      { file: "next-routes.lock", folder: "" },
      ROOMY,
    );

    expect(summary).toContain(
      "| changed | <code>/a&#37;09b</code> | <code>static</code> | <code>dynamic</code> |",
    );
    expect(summary).toContain(
      "| added | <code>/two&#37;0Alines</code> |  | <code>static</code> |",
    );
    expect(summary).toContain(
      "| removed | <code>/old&#37;1B&#91;31m</code> | <code>static</code> |  |",
    );
  });

  it("names them so in the annotations of the lockfile", () => {
    expect.hasAssertions();

    expect(annotate(REPORT, "next-routes.lock")).toBe(
      [
        '::error file=next-routes.lock,line=2,title=Route renders differently::/a%2509b is recorded as "static" and now renders as "dynamic".',
        '::error file=next-routes.lock,title=Route added::/two%250Alines renders as "static" and is not recorded yet.',
        '::error file=next-routes.lock,line=3,title=Route removed::/old%251B[31m is recorded as "static", but the build no longer has it.',
        "",
      ].join("\n"),
    );
  });

  it("keeps their names as they are in the JSON", () => {
    expect.hasAssertions();

    expect(JSON.parse(renderJson(REPORT))).toMatchObject({
      added: [{ route: "/two\nlines" }],
      changed: [{ route: "/a\tb" }],
      removed: [{ route: "/old\u001B[31m" }],
    });
  });
});
