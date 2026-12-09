import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { SUBJECT } from "../build/project.fixtures.js";
import { failureReport } from "./report.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

// A job that runs the command in the folder of its app, `apps/web`.
const IN_APP = { file: "apps/web/next-routes.lock", folder: "apps/web" };
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;
const ACCEPT = "```sh\nnpx next-routes-lockfile update\n```";

describe("summarize for a job that runs in a folder of its repository", () => {
  it("names the lockfile by its path in the repository", () => {
    expect.hasAssertions();

    expect(summarize(DRIFT_REPORT, IN_APP, ROOMY)).toContain(
      "\n\n**✗ apps/web/next-routes&#46;lock does not match this build&#58; 3 routes differ&#46;**\n\n",
    );
  });

  it("says in which folder to run the command", () => {
    expect.hasAssertions();

    expect(summarize(DRIFT_REPORT, IN_APP, ROOMY)).toContain(
      `\n\nRun it in <code>apps/web</code>:\n\n${ACCEPT}\n\n`,
    );
  });

  it("says in the prompt in which folder the command ran", () => {
    expect.hasAssertions();

    expect(summarize(DRIFT_REPORT, IN_APP, ROOMY)).toContain(
      "\n\n```text\n`next-routes-lockfile check` failed for this Next.js app. It ran in the folder `apps/web` of the repository: run the commands of the report there, where its paths start. This is its report:\n\n✗ next-routes.lock does not match",
    );
  });

  it("names no folder for a job at the root of the repository", () => {
    expect.hasAssertions();

    const summary = summarize(
      DRIFT_REPORT,
      { file: "next-routes.lock", folder: "" },
      ROOMY,
    );

    expect(summary).toContain(`lockfile:\n\n${ACCEPT}\n\n`);
    expect(summary).not.toContain("Run it in");
    expect(summary).not.toContain("It ran in the folder");
  });

  it("names no folder for a report without a command", () => {
    expect.hasAssertions();

    expect(summarize(MATCH_REPORT, IN_APP, ROOMY)).toBe(
      "### next-routes-lockfile: <code>apps/web/next-routes&#46;lock</code>\n\n**✓ apps/web/next-routes&#46;lock matches this build &#40;2 routes&#41;&#46;**\n\n",
    );
  });
});

describe("summarize for a path with a control character", () => {
  // HTML reads the reference of U+0085 as the one of U+2026, `…`.
  it("writes a control character of a path as an escape", () => {
    expect.hasAssertions();

    const summary = summarize(
      MATCH_REPORT,
      { file: "a\u{85}b/next-routes.lock", folder: "a\u{85}b" },
      ROOMY,
    );

    expect(summary).toContain(
      "### next-routes-lockfile: <code>&#34;a&#92;u0085b/next-routes&#46;lock&#34;</code>",
    );
    expect(summary).toContain(
      "**✓ &#34;a&#92;u0085b/next-routes&#46;lock&#34; matches this build",
    );
    expect(summary).not.toContain("&#133;");
  });
});

describe("summarize for a headline without the lockfile", () => {
  it("leaves a headline that does not name the lockfile as it is", () => {
    expect.hasAssertions();

    const report = failureReport(SUBJECT, {
      detail: "Fix it.",
      headline: "The build failed.",
    });

    expect(summarize(report, IN_APP, ROOMY)).toContain(
      "\n\n**✗ The build failed&#46;**\n\n",
    );
  });
});
