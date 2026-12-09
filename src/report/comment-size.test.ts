import { describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import { SUBJECT } from "../build/project.fixtures.js";
import { commentThrough } from "./pull-request.fixtures.js";
import { driftOfMany } from "./report.fixtures.js";
import { failureReport } from "./report.js";
import { fakeGitHub } from "./comment.fixtures.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 5000 });

// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;
// Enough routes for a report that is longer than that.
const MANY_ROUTES = 2000;
const MARK = "<!-- next-routes-lockfile next-routes.lock -->\n";

describe("commentOnPullRequest with more routes than a comment holds", () => {
  it("writes as much of the report as GitHub takes", async () => {
    expect.hasAssertions();

    const report = driftOfMany(MANY_ROUTES);
    const github = fakeGitHub();
    const recorded = await commentThrough(report, github.call);
    const comment = github.bodies().join("");

    expect(Buffer.byteLength(comment)).toBeLessThanOrEqual(COMMENT_ROOM);
    // The mark counts too: without it, one more row would fit.
    expect(comment).toBe(
      `${MARK}${summarize(report, { file: "next-routes.lock", folder: "" }, COMMENT_ROOM - Buffer.byteLength(MARK))}`,
    );
    expect(comment).toContain("This report is too long for GitHub");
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

    expect(Buffer.byteLength(comment)).toBeLessThanOrEqual(COMMENT_ROOM);
    expect(comment).toContain(
      "**✗ The build failed&#46;**\n\nThis report is too long for GitHub. The output of the command has all of it.",
    );
  });
});
