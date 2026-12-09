import { bugOf, plainly, renderJson, renderText } from "./render.js";
import { describe, expect, it, vi } from "vitest";
import { SUBJECT } from "../build/project.fixtures.js";
import { failureReport } from "./report.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

// An error whose words name what only the log of a job should show.
const SECRET = "config of /home/runner/work/shop with key ab12";
const REPORT = failureReport(SUBJECT, bugOf(new Error(SECRET)));
const AT_ROOT = { file: "next-routes.lock", folder: "" };
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;

describe("the details of an error", () => {
  it("are in the text that the command prints", () => {
    expect.hasAssertions();

    expect(renderText(REPORT, plainly)).toContain(`    Error: ${SECRET}\n`);
  });

  it("are in the JSON that the command prints", () => {
    expect.hasAssertions();

    expect(JSON.parse(renderJson(REPORT))).toMatchObject({
      detail: expect.stringContaining("This is a bug.") as unknown,
      evidence: expect.stringContaining(SECRET) as unknown,
    });
  });

  it("stay out of a summary and a comment on GitHub, which say where they are", () => {
    expect.hasAssertions();

    const markdown = summarize(REPORT, AT_ROOT, ROOMY);

    expect(markdown).not.toContain("ab12");
    expect(markdown).toContain(
      "\n\nThe output of the command, in the log of the job, shows them.\n",
    );
  });
});
