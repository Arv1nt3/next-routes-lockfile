import { DRIFT_REPORT, MATCH_REPORT, PRICING } from "./report.fixtures.js";
import { SUBJECT, buildThatRecords } from "../build/project.fixtures.js";
import { annotate, locationOf, publishToGitHub, warningOf } from "./github.js";
import { describe, expect, it, vi } from "vitest";
import { driftReport, failureReport } from "./report.js";
import type { Environment } from "../shared/environment.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "../cli/system.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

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
      headline: "The build failed at 100%,\r\nso nothing was recorded.",
    });

    expect(annotate(report, "next-routes.lock")).toBe(
      "::error title=next-routes-lockfile::The build failed at 100%25,%0D%0Aso nothing was recorded.\n",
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
      '::error file=apps/a%2Cb%3Ac/next-routes.lock,title=Route added::/a%2525b%250D renders as "static" and is not recorded yet.\n',
    );
  });
});

describe(warningOf, () => {
  it("writes a warning on one line of the log", () => {
    expect.hasAssertions();

    expect(warningOf("No answer at 100%.\nTry again.")).toBe(
      "::warning title=next-routes-lockfile::No answer at 100%25.%0ATry again.\n",
    );
  });

  it("ends the words of an error with a full stop", () => {
    expect.hasAssertions();

    expect(warningOf("Could not write it. EISDIR: open 'a'")).toBe(
      "::warning title=next-routes-lockfile::Could not write it. EISDIR: open 'a'.\n",
    );
  });
});

describe(publishToGitHub, () => {
  it.each<Environment>([{}, { GITHUB_STEP_SUMMARY: "" }])(
    "does nothing outside GitHub Actions, with %o",
    async (environment) => {
      expect.hasAssertions();

      const cwd = await makeTempDir();
      const recorded = recordSystem(cwd, buildThatRecords(), environment);
      await publishToGitHub(
        DRIFT_REPORT,
        await locationOf(path.join(cwd, "next-routes.lock"), recorded.system),
        recorded.system,
      );

      expect(recorded.errors()).toBe("");
      await expect(fs.readdir(cwd)).resolves.toStrictEqual([]);
    },
  );

  it("annotates the lockfile by its path from where the command ran", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const recorded = recordSystem(cwd, buildThatRecords(), {
      GITHUB_ACTIONS: "true",
    });
    await publishToGitHub(
      DRIFT_REPORT,
      await locationOf(path.join(cwd, "next-routes.lock"), recorded.system),
      recorded.system,
    );

    expect(recorded.errors()).toBe(DRIFT_ANNOTATIONS);
  });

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
      await locationOf(path.join(cwd, "next-routes.lock"), recorded.system),
      recorded.system,
    );

    expect(recorded.errors()).toContain(
      "::error file=apps/web/next-routes.lock,line=2,",
    );
  });
});
