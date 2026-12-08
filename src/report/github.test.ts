import { DRIFT_HEADLINE, DRIFT_REPORT, PRICING } from "./report.fixtures.js";
import { SUBJECT, buildThatRecords } from "../build/project.fixtures.js";
import { annotate, publishToGitHub, summarize } from "./github.js";
import { describe, expect, it, vi } from "vitest";
import { driftReport, failureReport, matchReport } from "./report.js";
import { joinSections, renderPrompt } from "./render.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "../cli/system.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const TWO_ROUTES = 2;
const MATCH_REPORT = matchReport(SUBJECT, TWO_ROUTES);
const DRIFT_ANNOTATIONS = `::error file=next-routes.lock,line=2,title=Route renders differently::/blog/[slug] is recorded as "isr revalidate=300 paths=2" and now renders as "dynamic".
::error file=next-routes.lock,title=Route added::/pricing renders as "static" and is not recorded yet.
::error file=next-routes.lock,line=3,title=Route removed::/legacy is recorded as "static", but the build no longer has it.
`;

describe(annotate, () => {
  it("puts one error on the lockfile for every route that differs", () => {
    expect.hasAssertions();

    expect(annotate(DRIFT_REPORT, "next-routes.lock")).toBe(DRIFT_ANNOTATIONS);
  });

  it("says nothing about a run that went well", () => {
    expect.hasAssertions();

    expect(annotate(MATCH_REPORT, "next-routes.lock")).toBe("");
  });

  it("reports a run that belongs to no line with its headline", () => {
    expect.hasAssertions();

    const report = failureReport(SUBJECT, {
      detail: "Fix the build.",
      headline: "The build failed at 100%,\nso nothing was recorded.",
    });

    expect(annotate(report, "next-routes.lock")).toBe(
      "::error title=next-routes-lockfile::The build failed at 100%25,%0Aso nothing was recorded.\n",
    );
  });

  it("escapes what would end a property or a command early", () => {
    expect.hasAssertions();

    const diff = {
      added: [{ ...PRICING, route: "/a%b\r" }],
      changed: [],
      removed: [],
    };
    const report = driftReport(SUBJECT, diff, "");

    expect(annotate(report, "apps/a,b:c/next-routes.lock")).toBe(
      '::error file=apps/a%2Cb%3Ac/next-routes.lock,title=Route added::/a%25b%0D renders as "static" and is not recorded yet.\n',
    );
  });
});

describe(summarize, () => {
  it("shows the changes as a table with the command to accept them", () => {
    expect.hasAssertions();

    expect(summarize(DRIFT_REPORT)).toBe(
      joinSections([
        "### next-routes-lockfile",
        `**✗ ${DRIFT_HEADLINE}**`,
        [
          "| Change | Route | Recorded | This build |",
          "| --- | --- | --- | --- |",
          "| changed | `/blog/[slug]` | `isr revalidate=300 paths=2` | `dynamic` |",
          "| added | `/pricing` |  | `static` |",
          "| removed | `/legacy` | `static` |  |",
        ].join("\n"),
        DRIFT_REPORT.detail,
        "```sh\nnpx next-routes-lockfile update\n```",
        [
          "<details>",
          "<summary>Prompt for a coding agent</summary>",
          "",
          "````text",
          renderPrompt(DRIFT_REPORT),
          "````",
          "",
          "</details>",
        ].join("\n"),
      ]),
    );
  });

  it("shows only the headline of a run that went well", () => {
    expect.hasAssertions();

    expect(summarize(MATCH_REPORT)).toBe(
      "### next-routes-lockfile\n\n**✓ next-routes.lock matches this build (2 routes).**\n",
    );
  });

  it("keeps a route with a table separator in one cell", () => {
    expect.hasAssertions();

    const diff = {
      added: [{ ...PRICING, route: "/a|b" }],
      changed: [],
      removed: [],
    };

    expect(summarize(driftReport(SUBJECT, diff, ""))).toContain(
      "| added | `/a\\|b` |  | `static` |",
    );
  });
});

describe(publishToGitHub, () => {
  it("does nothing outside GitHub Actions", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const recorded = recordSystem(cwd, buildThatRecords());
    await publishToGitHub(
      DRIFT_REPORT,
      path.join(cwd, "next-routes.lock"),
      recorded.system,
    );

    expect(recorded.errors()).toBe("");
    await expect(fs.readdir(cwd)).resolves.toStrictEqual([]);
  });

  it("annotates the lockfile by its path from where the command ran", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const recorded = recordSystem(cwd, buildThatRecords(), {
      GITHUB_ACTIONS: "true",
    });
    await publishToGitHub(
      DRIFT_REPORT,
      path.join(cwd, "next-routes.lock"),
      recorded.system,
    );

    expect(recorded.errors()).toBe(DRIFT_ANNOTATIONS);
  });
});

describe("publishToGitHub in a job", () => {
  it("annotates the lockfile by its path in the repository", async () => {
    expect.hasAssertions();

    const repository = await makeTempDir();
    const cwd = path.join(repository, "apps", "web");
    const recorded = recordSystem(cwd, buildThatRecords(), {
      GITHUB_ACTIONS: "true",
      GITHUB_WORKSPACE: repository,
    });
    await publishToGitHub(
      DRIFT_REPORT,
      path.join(cwd, "next-routes.lock"),
      recorded.system,
    );

    expect(recorded.errors()).toContain(
      "::error file=apps/web/next-routes.lock,line=2,",
    );
  });

  it("adds every report to the summary of the job", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const summaryFile = path.join(cwd, "summary.md");
    const recorded = recordSystem(cwd, buildThatRecords(), {
      GITHUB_STEP_SUMMARY: summaryFile,
    });
    const lockfile = path.join(cwd, "next-routes.lock");
    await publishToGitHub(MATCH_REPORT, lockfile, recorded.system);
    await publishToGitHub(DRIFT_REPORT, lockfile, recorded.system);

    await expect(fs.readFile(summaryFile, "utf8")).resolves.toBe(
      summarize(MATCH_REPORT) + summarize(DRIFT_REPORT),
    );
    expect(recorded.errors()).toBe("");
  });
});
