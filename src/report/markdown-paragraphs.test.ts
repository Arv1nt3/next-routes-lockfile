import { describe, expect, it, vi } from "vitest";
import { SUBJECT } from "../build/project.fixtures.js";
import { failureReport } from "./report.js";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

const FILE = "next-routes.lock";
const AT_ROOT = { file: FILE, folder: "" };
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;

// The Markdown of a failed run with this detail, from the detail on.
const detailIn = (detail: string): string => {
  const summary = summarize(
    failureReport(SUBJECT, { detail, headline: "Failed." }),
    AT_ROOT,
    ROOMY,
  );
  return summary.slice(summary.indexOf("**\n\n") + "**\n\n".length);
};

describe("summarize with a detail wrapped for a terminal", () => {
  it("writes each paragraph on one line", () => {
    expect.hasAssertions();

    expect(detailIn("One line\nand the next.\n\nA second\nparagraph.")).toBe(
      "One line and the next.\n\nA second paragraph.\n\n",
    );
  });

  it("writes each item of a list on one line", () => {
    expect.hasAssertions();

    expect(
      detailIn(
        "The usual causes:\n  - One cause, told\n    in two lines.\n  - Another one.",
      ),
    ).toBe(
      "The usual causes:\n  - One cause, told in two lines.\n  - Another one.\n\n",
    );
  });

  it("writes a list that starts a paragraph one item a line", () => {
    expect.hasAssertions();

    expect(detailIn("Causes:\n\n  - One\n    cause.\n  - Another.")).toBe(
      "Causes:\n\n  - One cause.\n  - Another.\n\n",
    );
  });

  it("keeps a block indented as code as it is", () => {
    expect.hasAssertions();

    expect(
      detailIn(
        "This command failed:\n\n    next build\n    --debug\n\nFix it.",
      ),
    ).toBe(
      "This command failed:\n\n    next build\n    --debug\n\nFix it.\n\n",
    );
  });
});
