import {
  SNAPSHOT_FILE_VARIABLE,
  otherBuildsFileOf,
} from "../shared/environment.js";
import {
  buildThatRecords,
  installNext,
  makeProject,
} from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PULL_REQUEST } from "../report/pull-request.fixtures.js";
import type { RunBuild } from "../build/run-build.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";

vi.setConfig({ testTimeout: 5000 });

const SECRET = "privateRoot";
const STATUS_ERROR = 2;
const DRIFT = 1;
const HEADER = "# next-routes-lockfile format 1\n";
const LOCK = "next-routes.lock";
const BEFORE = `${HEADER}/guide/[id] static paths=3\n`;
const AFTER = `${HEADER}/guide/[id] static paths=4\n`;
const ACTIONS = { ...PULL_REQUEST, GITHUB_ACTIONS: "true" };
const MARKDOWN = "summary.md";
const JSON_COMMAND = ["check", "--json", "--comment"];

const inJob = (cwd: string, build: RunBuild): ReturnType<typeof recordSystem> =>
  recordSystem(cwd, build, {
    ...ACTIONS,
    GITHUB_STEP_SUMMARY: path.join(cwd, MARKDOWN),
  });

const privateApp = async (): Promise<string> => {
  const cwd = path.join(await makeTempDir(), SECRET);
  await fs.mkdir(cwd);
  return cwd;
};

const otherApp: RunBuild = async (_command, environment) => {
  const snapshot = String(environment[SNAPSHOT_FILE_VARIABLE]);
  await fs.writeFile(
    otherBuildsFileOf(snapshot),
    `${JSON.stringify(path.resolve(SECRET, "app"))}\n`,
  );
  return 0;
};

const installation = async (kind: string): Promise<string> => {
  const cwd = await privateApp();
  if (kind === "damaged") {
    await installNext(cwd, "bad");
  }
  return cwd;
};

const withDrift = async (): Promise<string> => {
  const cwd = await privateApp();
  await installNext(cwd, '{"version":"16.2.0"}');
  await fs.writeFile(path.join(cwd, LOCK), BEFORE);
  return cwd;
};

const invocation = (kind: string, cwd: string): readonly string[] =>
  kind === "custom" ? ["--", "node", SECRET] : ["--dir", cwd];

describe("default build failures shared on GitHub", () => {
  it.each(["missing", "damaged"])(
    "keeps a %s installation path local",
    async (kind) => {
      expect.hasAssertions();

      const cwd = await installation(kind);
      const app = inJob(cwd, buildThatRecords());

      await expect(run(JSON_COMMAND, app.system)).resolves.toBe(STATUS_ERROR);
      expect(app.output()).toContain(SECRET);
      expect(app.errors()).toBe(
        "::error title=next-routes-lockfile::The command could not verify the routes of this app.\n",
      );
      expect(app.comments().join("")).toContain(
        "Read the first error in the step log. Fix the problem, then run `npx next-routes-lockfile check` from the app folder.",
      );

      const summary = await fs.readFile(path.join(cwd, MARKDOWN), "utf8");

      expect(app.comments().join("") + summary).not.toContain(SECRET);
    },
  );

  it.each([otherApp, vi.fn<RunBuild>().mockRejectedValue(new Error(SECRET))])(
    "keeps operating system errors and the paths of other apps local",
    async (build) => {
      expect.hasAssertions();

      const cwd = await makeProject();
      const app = inJob(cwd, build);

      await expect(run(JSON_COMMAND, app.system)).resolves.toBe(STATUS_ERROR);
      expect(app.output()).toContain(SECRET);
      expect(app.errors() + app.comments().join("")).not.toContain(SECRET);
      expect(app.comments().join("")).toContain("step log");
      await expect(
        fs.readFile(path.join(cwd, MARKDOWN), "utf8"),
      ).resolves.not.toContain(SECRET);
    },
  );
});

describe("a private command and public route drift", () => {
  it.each(["custom", "absolute"])(
    "keeps the %s invocation local and explains count changes",
    async (kind) => {
      expect.hasAssertions();

      const cwd = await withDrift();
      const app = inJob(cwd, buildThatRecords(AFTER));
      const extra = invocation(kind, cwd);

      await expect(run([...JSON_COMMAND, ...extra], app.system)).resolves.toBe(
        DRIFT,
      );
      expect(app.output()).toContain(SECRET);
      expect(app.errors() + app.comments().join("")).not.toContain(SECRET);

      const summary = await fs.readFile(path.join(cwd, MARKDOWN), "utf8");

      expect(summary).not.toContain(SECRET);
      expect(summary).toContain("paths=*");
    },
  );

  it("preserves help for a damaged lockfile", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    await fs.writeFile(path.join(cwd, LOCK), "bad\n");
    const app = inJob(cwd, buildThatRecords(AFTER));

    await expect(run(JSON_COMMAND, app.system)).resolves.toBe(STATUS_ERROR);
    expect(app.comments().join("")).toContain("Fix that line");
    expect(app.comments().join("")).toContain(
      "npx next-routes-lockfile update",
    );
    expect(app.errors()).toContain("Unreadable lockfile");
  });
});

describe("where to run the next command in a GitHub job", () => {
  it("keeps a safe relative command for a new lockfile", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const app = inJob(cwd, buildThatRecords(AFTER));

    await expect(
      run([...JSON_COMMAND, "--dir", "."], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.comments().join("")).toContain(
      "npx next-routes-lockfile update --dir .",
    );
  });

  it("offers a local command without disclosing an absolute directory", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const app = inJob(cwd, buildThatRecords(AFTER));

    await expect(
      run([...JSON_COMMAND, "--dir", cwd], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.comments().join("")).toContain(
      "Create it and commit it:\n\nReview the local check output. To accept an intended change, run `npx next-routes-lockfile update` from the app folder.",
    );
    expect(app.comments().join("")).not.toContain("--dir");
  });
});

describe("public instructions for private apps", () => {
  it("uses a single public filename and replaces the local command introduction", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const app = inJob(cwd, buildThatRecords(AFTER));
    const dir = await withDrift();

    await expect(
      run([...JSON_COMMAND, "--dir", dir], app.system),
    ).resolves.toBe(DRIFT);

    const summary = await fs.readFile(path.join(cwd, MARKDOWN), "utf8");

    for (const published of [summary, app.comments().join("")]) {
      expect(published).toContain(
        "**✗ next-routes&#46;lock does not match this build&#58; 1 route differs&#46;**",
      );
      expect(published).toContain("Review the local check output.");
      expect(published).not.toContain(
        "If this change is intended, record it and commit the lockfile:",
      );
    }
  });
});

describe("private folders outside the workspace", () => {
  it("keeps an external working folder out of the prompt of a checked-out app", async () => {
    expect.hasAssertions();

    const cwd = await privateApp();
    const dir = await withDrift();
    const app = recordSystem(cwd, buildThatRecords(AFTER), {
      ...ACTIONS,
      GITHUB_WORKSPACE: dir,
    });

    await expect(
      run([...JSON_COMMAND, "--dir", dir], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.comments().join("")).not.toContain(SECRET);
    expect(app.comments().join("")).toContain(
      "<!-- next-routes-lockfile next-routes.lock -->",
    );
    expect(app.comments().join("")).toContain("Prompt for a coding agent");
  });

  it("also keeps the app path out of the marker and prompt", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const app = inJob(cwd, buildThatRecords(AFTER));
    const dir = await withDrift();

    await expect(
      run([...JSON_COMMAND, "--dir", dir], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.comments().join("")).toMatch(
      /^<!-- next-routes-lockfile external-[a-f0-9]{64} -->/u,
    );

    const summary = await fs.readFile(path.join(cwd, MARKDOWN), "utf8");

    expect(app.errors() + app.comments().join("") + summary).not.toContain(
      SECRET,
    );
    expect(summary).toContain("next-routes.lock does not match this build");
    expect(summary).toContain("paths=*");
  });

  it("keeps a traversing relative command local, even when the path starts inside the checkout", async () => {
    expect.hasAssertions();

    const cwd = await makeProject();
    const app = inJob(cwd, buildThatRecords(AFTER));
    const dir = `subfolder/../${path.relative(cwd, await withDrift())}`;

    await expect(
      run([...JSON_COMMAND, "--dir", dir], app.system),
    ).resolves.toBe(DRIFT);
    expect(app.output()).toContain(SECRET);
    expect(app.comments().join("")).not.toContain(SECRET);
    expect(app.comments().join("")).not.toContain("--dir");
  });
});
