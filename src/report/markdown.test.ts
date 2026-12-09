import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { driftReport, failureReport } from "./report.js";
import { joinSections, renderPrompt } from "./render.js";
import type { Report } from "./report.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { routeOf } from "../core/classify.fixtures.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

const FILE = "next-routes.lock";
const AT_ROOT = { file: FILE, folder: "" };
const HEADING = "### next-routes-lockfile: <code>next-routes&#46;lock</code>";
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;
const TABLE_HEAD =
  "| Change | Route | Recorded | This build |\n| --- | --- | --- | --- |";

const rowOf = (route: string): string =>
  `| added | <code>${route}</code> |  | <code>static</code> |`;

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

describe(summarize, () => {
  it("shows the changes as a table with the command to accept them", () => {
    expect.hasAssertions();

    expect(summarize(DRIFT_REPORT, AT_ROOT, ROOMY)).toBe(
      `${joinSections([
        HEADING,
        "**✗ next-routes&#46;lock does not match this build&#58; 3 routes differ&#46;**",
        [
          TABLE_HEAD,
          "| changed | <code>/blog/&#91;slug&#93;</code> | <code>isr revalidate=300 paths=2</code> | <code>dynamic</code> |",
          "| added | <code>/pricing</code> |  | <code>static</code> |",
          "| removed | <code>/legacy</code> | <code>static</code> |  |",
        ].join("\n"),
        "How a route renders decides how fast it is, how fresh its data is and what it costs to serve. Its mode (static, isr, ppr or dynamic), how often it is revalidated and how many of its paths are prerendered can each change with a small edit to the route or to a layout above it. A change like that should be a decision, so it has to be recorded.",
        "If this change is intended, record it and commit the lockfile:",
        "```sh\nnpx next-routes-lockfile update\n```",
        [
          "<details>",
          "<summary>Prompt for a coding agent</summary>",
          "",
          "```text",
          renderPrompt(DRIFT_REPORT),
          "```",
          "",
          "</details>",
        ].join("\n"),
      ])}\n`,
    );
  });

  it("shows only the headline of a run that went well", () => {
    expect.hasAssertions();

    // The blank line at the end keeps the heading of a next report apart.
    expect(summarize(MATCH_REPORT, AT_ROOT, ROOMY)).toBe(
      `${HEADING}\n\n**✓ next-routes&#46;lock matches this build &#40;2 routes&#41;&#46;**\n\n`,
    );
  });

  it("shows what to do about a run that failed, without a command", () => {
    expect.hasAssertions();

    const report = failureReport(SUBJECT, {
      detail: "Fix the build and run this again.",
      headline: "The build <failed>.",
    });

    expect(summarize(report, AT_ROOT, ROOMY)).toBe(
      `${HEADING}\n\n**✗ The build &#60;failed&#62;&#46;**\n\nFix the build and run this again.\n\n`,
    );
  });
});

describe("summarize with text that Markdown would read as syntax", () => {
  it("writes a route so that GitHub shows it as it is", () => {
    expect.hasAssertions();

    const report = reportOfAdded(["/a|b`<i>*_@c", "/😀"]);
    const summary = summarize(report, AT_ROOT, ROOMY);

    expect(summary).toContain(
      `${rowOf("/a&#124;b&#96;&#60;i&#62;&#42;&#95;&#64;c")}\n`,
    );
    expect(summary).toContain(`${rowOf("/&#128512;")}\n`);
  });

  it("names the lockfile by the path it was given", () => {
    expect.hasAssertions();

    expect(
      summarize(
        MATCH_REPORT,
        { file: "apps/web/next-routes.lock", folder: "" },
        ROOMY,
      ),
    ).toMatch(
      /^### next-routes-lockfile: <code>apps\/web\/next-routes&#46;lock<\/code>\n\n/u,
    );
  });

  it("closes a block only after the backticks that the block holds", () => {
    expect.hasAssertions();

    const accept = "npx next-routes-lockfile update -- 'echo ```'";
    const summary = summarize({ ...DRIFT_REPORT, accept }, AT_ROOT, ROOMY);

    expect(summary).toContain(`\n\n\`\`\`\`sh\n${accept}\n\`\`\`\`\n\n`);
    expect(summary).toContain("\n\n````text\n`next-routes-lockfile check`");
    expect(summary).toContain("\n````\n\n</details>\n\n");
  });
});
