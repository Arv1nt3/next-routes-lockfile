import { REPOSITORY, expectRun, readReport, runCli } from "./harness.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_DIFFERENT = 1;
const CHECK = ["check", "--dir", "fixtures/drift"];
const ACCEPT = "npx next-routes-lockfile update --dir fixtures/drift";

// The root layout of this fixture reads a cookie, which made its pages
// dynamic. Its lockfile still has them static, and has a route that is gone.
const DIFFERENCES = [
  "✗ fixtures/drift/next-routes.lock does not match this build: 5 routes differ.",
  "",
  "  ~ changed  /             static -> dynamic",
  "  ~ changed  /blog/[slug]  static paths=2 -> dynamic",
  "  ~ changed  /pricing      static -> dynamic",
  "  + added    /api/health   static",
  "  - removed  /legacy       static",
  "",
].join("\n");

describe("check of an app whose routes changed", () => {
  it("fails, lists every difference and gives the command that accepts them", async () => {
    expect.hasAssertions();

    const run = await runCli(CHECK);

    expect(run.stdout.startsWith(DIFFERENCES)).toBe(true);
    expect(run.stdout).toContain(
      `\n  ${ACCEPT}\n\nFor a coding agent: do not run this command only`,
    );
    expect(run.code).toBe(EXIT_DIFFERENT);
  });

  it("prints the same words in colour where colours are asked for", async () => {
    expect.hasAssertions();

    // One after the other: two builds of one fixture at once would write
    // over each other's output.
    const plain = await runCli(CHECK);
    const coloured = await runCli(CHECK, {
      environment: { FORCE_COLOR: "1" },
    });

    expect(plain.stdout.startsWith(DIFFERENCES)).toBe(true);
    expect(stripVTControlCharacters(coloured.stdout)).toBe(plain.stdout);
    expect(coloured.stdout).not.toBe(plain.stdout);
    expect(coloured.code).toBe(EXIT_DIFFERENT);
  });

  it("prints the same result as JSON, and nothing else, with --json", async () => {
    expect.hasAssertions();

    const run = await runCli([...CHECK, "--json"]);
    const report = readReport(run);

    expect(report).toMatchObject({
      accept: ACCEPT,
      added: [{ now: "static", route: "/api/health" }],
      changed: [
        { now: "dynamic", route: "/", was: "static" },
        { now: "dynamic", route: "/blog/[slug]", was: "static paths=2" },
        { now: "dynamic", route: "/pricing", was: "static" },
      ],
      lockfile: "fixtures/drift/next-routes.lock",
      removed: [{ route: "/legacy", was: "static" }],
      status: "drift",
      version: 1,
    });
    expect(run.stdout).toContain(
      '"prompt": "`next-routes-lockfile check` failed for this Next.js app.',
    );
    expect(run.code).toBe(EXIT_DIFFERENT);
  });
});

const PREVIOUS = "Earlier steps\n";

const makeSummary = async (): Promise<string> => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "summary-"));
  onTestFinished(async () => {
    await fs.rm(folder, { force: true, recursive: true });
  });
  const file = path.join(folder, "job.md");
  await fs.writeFile(file, PREVIOUS);
  return file;
};

describe("check in GitHub Actions", () => {
  it("annotates the lines of the lockfile and fills in the job summary", async () => {
    expect.hasAssertions();

    const summaryFile = await makeSummary();
    const run = await runCli(CHECK, {
      environment: {
        GITHUB_ACTIONS: "true",
        GITHUB_STEP_SUMMARY: summaryFile,
        GITHUB_WORKSPACE: REPOSITORY,
      },
    });

    expectRun(
      run,
      { code: run.code, warned: run.stderr.includes("::warning") },
      { code: EXIT_DIFFERENT, warned: false },
    );

    expect(run.stderr).toContain(
      '::error file=fixtures/drift/next-routes.lock,line=3,title=Route renders differently::/blog/[slug] is recorded as "static paths=2" and now renders as "dynamic".',
    );
    expect(run.stderr).toContain(
      "::error file=fixtures/drift/next-routes.lock,line=4,title=Route removed::",
    );

    const summary = await fs.readFile(summaryFile, "utf8");

    expect(summary.startsWith(PREVIOUS)).toBe(true);
    expect(summary).toContain(
      "| changed | <code>/pricing</code> | <code>static</code> | <code>dynamic</code> |",
    );
    expect(summary).toContain("<summary>Prompt for a coding agent</summary>");
  });
});
