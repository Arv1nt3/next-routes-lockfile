import { BLOG_NOW, LOCKED_TEXT, PRICING } from "../report/report.fixtures.js";
import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../shared/environment.js";
import type { RecordedSystem } from "./system.fixtures.js";
import { USAGE } from "./args.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
// What the adapter writes for a build with these two routes.
const BUILT_TEXT = serializeLockfile([BLOG_NOW, PRICING]);

// Stands in for the colours of a terminal, so that painted text shows.
const bracketing = (text: string): string => `[${text}]`;

// An app whose build records `BUILT_TEXT`, with `lockedText` as its lockfile.
const appWith = async (
  lockedText?: string,
  environment: Environment = {},
): Promise<RecordedSystem> => {
  const projectDir = await makeProject();
  if (lockedText !== undefined) {
    await fs.writeFile(path.join(projectDir, "next-routes.lock"), lockedText);
  }
  return recordSystem(projectDir, buildThatRecords(BUILT_TEXT), environment);
};

describe("run without a build", () => {
  it("prints how the command is used", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["--help"], app.system)).resolves.toBe(0);
    expect(app.output()).toBe(USAGE);
    expect(app.builds).toHaveLength(0);
  });

  it("prints the version", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["--version"], app.system)).resolves.toBe(0);
    expect(app.output()).toMatch(/^\d+\.\d+\.\d+\n$/u);
  });

  it("explains a command line it cannot read and points at the help", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["build"], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toBe(
      "✗ Unknown command `build`. Expected `check` or `update`.\nRun `next-routes-lockfile --help` to see how it is used.\n",
    );
    expect(app.output()).toBe("");
  });
});

describe("run check", () => {
  it("passes when the build has the routes of the lockfile", async () => {
    expect.hasAssertions();

    const app = await appWith(BUILT_TEXT);

    await expect(run(["check"], app.system)).resolves.toBe(0);
    expect(app.output()).toBe(
      "✓ next-routes.lock matches this build (2 routes).\n",
    );
    expect(app.errors()).toBe("");
  });

  it("fails and shows what differs when a route renders differently", async () => {
    expect.hasAssertions();

    const app = await appWith(LOCKED_TEXT);

    await expect(run(["check"], app.system)).resolves.toBe(EXIT_DIFFERENT);
    expect(app.output()).toContain(
      "  ~ changed  /blog/[slug]  isr revalidate=300 paths=2 -> dynamic",
    );
    expect(app.output()).toContain("\n  npx next-routes-lockfile update\n");
  });

  it("fails when there is no lockfile to compare with", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check"], app.system)).resolves.toBe(EXIT_DIFFERENT);
    expect(app.output()).toContain("next-routes.lock does not exist yet.");
  });
});

describe("run on a terminal", () => {
  it("paints a report with the colours of the stream it goes to", async () => {
    expect.hasAssertions();

    const app = await appWith(BUILT_TEXT);
    const stdout = { ...app.system.stdout, paint: bracketing };

    await expect(run(["check"], { ...app.system, stdout })).resolves.toBe(0);
    expect(app.output()).toBe(
      "[✓ next-routes.lock matches this build (2 routes).]\n",
    );
  });
});

describe("run for a pull request", () => {
  it("comments on the pull request only when asked to", async () => {
    expect.hasAssertions();

    const app = await appWith(LOCKED_TEXT, {
      GITHUB_REF: "refs/pull/7/merge",
      GITHUB_REPOSITORY: "acme/shop",
      NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
    });
    await run(["check"], app.system);

    expect(app.comments()).toHaveLength(0);

    await expect(run(["check", "--comment"], app.system)).resolves.toBe(
      EXIT_DIFFERENT,
    );
    expect(app.comments().join("")).toContain(
      "<!-- next-routes-lockfile next-routes.lock -->\n### next-routes-lockfile",
    );
  });
});

describe("run update", () => {
  it("writes the lockfile of the app in the current folder", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["update"], app.system)).resolves.toBe(0);
    expect(app.output()).toBe(
      "✓ Wrote next-routes.lock (2 routes). Commit it.\n",
    );
    await expect(
      fs.readFile(path.join(app.system.cwd, "next-routes.lock"), "utf8"),
    ).resolves.toBe(BUILT_TEXT);
  });

  it("works on the app that --dir names", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = { ...app.system, cwd: path.dirname(app.system.cwd) };
    const dir = path.basename(app.system.cwd);

    await expect(run(["update", "--dir", dir], system)).resolves.toBe(0);
    expect(app.output()).toBe(
      `✓ Wrote ${dir}/next-routes.lock (2 routes). Commit it.\n`,
    );
    expect(app.builds).toMatchObject([
      {
        command: { cwd: app.system.cwd },
        environment: { NEXT_ROUTES_LOCKFILE_DIR: app.system.cwd },
      },
    ]);
  });

  it.each<{ readonly argv: readonly string[] }>([
    { argv: ["update", "--", "npm", "run", "build"] },
    { argv: ["update", "npm", "run", "build"] },
  ])("builds with the build command of $argv", async ({ argv }) => {
    expect.hasAssertions();

    const app = await appWith();
    await run(argv, app.system);

    expect(app.builds).toMatchObject([
      { command: { cwd: app.system.cwd, file: "npm run build", shell: true } },
    ]);
  });
});

describe("run that cannot tell", () => {
  it("reports why on the error stream", async () => {
    expect.hasAssertions();

    const app = await appWith(BUILT_TEXT);
    const system = { ...app.system, build: buildThatRecords() };

    await expect(run(["check"], system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain(
      "The build finished without reporting its routes.",
    );
    expect(app.output()).toBe("");
  });

  it("reports an app it cannot build without building it", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check", "--dir", "missing"], app.system)).resolves.toBe(
      EXIT_ERROR,
    );
    expect(app.errors()).toContain("missing is not a folder.");
    expect(app.builds).toHaveLength(0);
  });

  it("reports an error it did not expect and asks for a bug report", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = {
      ...app.system,
      build: async (): Promise<boolean> => {
        await Promise.resolve();
        throw new Error("spawn EACCES");
      },
    };

    await expect(run(["check"], system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain(
      "✗ next-routes-lockfile ran into an unexpected error.\n",
    );
    expect(app.errors()).toContain("Error: spawn EACCES");
  });
});

describe("run --json", () => {
  it("prints the report as JSON and nothing else", async () => {
    expect.hasAssertions();

    const app = await appWith(LOCKED_TEXT);

    await expect(run(["check", "--json"], app.system)).resolves.toBe(
      EXIT_DIFFERENT,
    );

    const document: unknown = JSON.parse(app.output());

    expect(document).toMatchObject({
      accept: "npx next-routes-lockfile update",
      added: [{ now: "static", route: "/pricing" }],
      lockfile: "next-routes.lock",
      status: "drift",
    });
    expect(app.errors()).toBe("");
  });

  it("prints a run that could not tell as JSON too", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = { ...app.system, build: buildThatRecords() };

    await expect(run(["check", "--json"], system)).resolves.toBe(EXIT_ERROR);

    const document: unknown = JSON.parse(app.output());

    expect(document).toMatchObject({
      message: "The build finished without reporting its routes.",
      status: "error",
    });
    expect(app.errors()).toBe("");
  });
});

describe("run in GitHub Actions", () => {
  it("annotates the lockfile and fills in the summary of the job", async () => {
    expect.hasAssertions();

    const summaryFile = path.join(await makeProject(), "summary.md");
    const app = await appWith(LOCKED_TEXT, {
      GITHUB_ACTIONS: "true",
      GITHUB_STEP_SUMMARY: summaryFile,
    });
    await run(["check", "--json"], app.system);

    expect(app.errors()).toContain(
      "::error file=next-routes.lock,line=2,title=Route renders differently::",
    );
    await expect(fs.readFile(summaryFile, "utf8")).resolves.toContain(
      "| changed | <code>/blog/&#91;slug&#93;</code> | <code>isr revalidate=300 paths=2</code> | <code>dynamic</code> |",
    );
  });
});
