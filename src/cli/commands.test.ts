import {
  BLOG_NOW,
  BLOG_WAS,
  LOCKED_TEXT,
  PRICING,
} from "../report/report.fixtures.js";
import type { Place, Target } from "./commands.js";
import { check, targetOf, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import type { RunRequest } from "./args.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordingOf } from "../build/project.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const SECOND_LINE = 2;
const PRICING_TEXT = "# next-routes-lockfile format 1\n/pricing static\n";
// The blog of the fixtures, recorded with any number of paths.
const OPEN_TEXT =
  "# next-routes-lockfile format 1\n/blog/[slug] isr revalidate=300 paths=*\n";
const REQUEST: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};

// A command line run in `cwd`, not started by a package manager.
const at = (cwd: string): Place => ({ cwd, environment: {} });
const WORK = at(path.resolve("work"));

// A target in a fresh folder, with `lockedText` as its lockfile when given.
const makeTarget = async (lockedText?: string): Promise<Target> => {
  const target = targetOf(REQUEST, at(await makeTempDir()));
  if (lockedText !== undefined) {
    await fs.writeFile(target.file, lockedText);
  }
  return target;
};

describe(targetOf, () => {
  it("puts the lockfile in the folder the command ran in", () => {
    expect.hasAssertions();

    const cwd = path.resolve("work");

    expect(targetOf(REQUEST, at(cwd))).toStrictEqual({
      file: path.join(cwd, "next-routes.lock"),
      projectDir: cwd,
      subject: {
        accept: "npx next-routes-lockfile update",
        command: "check",
        lockfile: "next-routes.lock",
      },
    });
  });

  it("puts the lockfile in the folder of the app given with --dir", () => {
    expect.hasAssertions();

    const cwd = path.resolve("work");
    const request = { ...REQUEST, dir: path.join("apps", "web") };

    expect(targetOf(request, at(cwd))).toMatchObject({
      file: path.join(cwd, "apps", "web", "next-routes.lock"),
      projectDir: path.join(cwd, "apps", "web"),
      subject: { lockfile: "apps/web/next-routes.lock" },
    });
  });
});

describe("targetOf accept command", () => {
  it("repeats the folder and the build command of the request", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["npm", "run", "build"],
      dir: "apps/web",
    };

    expect(targetOf(request, WORK).subject.accept).toBe(
      "npx next-routes-lockfile update --dir apps/web -- npm run build",
    );
  });

  it("uses the package manager that started the command", () => {
    expect.hasAssertions();

    const place = {
      cwd: path.resolve("work"),
      environment: { npm_config_user_agent: "pnpm/9.12.0 npm/? node/v22.11.0" },
    };

    expect(targetOf(REQUEST, place).subject.accept).toBe(
      "pnpm exec next-routes-lockfile update",
    );
  });

  it("quotes every word that a shell would not read as it is", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["cd apps/web && pnpm build"],
      dir: "my app",
    };

    expect(targetOf(request, WORK).subject.accept).toBe(
      "npx next-routes-lockfile update --dir 'my app' -- 'cd apps/web && pnpm build'",
    );
  });

  it("writes the folder with forward slashes", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, dir: path.join("apps", "web") };

    expect(targetOf(request, WORK).subject.accept).toBe(
      "npx next-routes-lockfile update --dir apps/web",
    );
  });
});

describe(check, () => {
  it("passes when the build has the routes of the lockfile", async () => {
    expect.hasAssertions();

    const target = await makeTarget(LOCKED_TEXT);
    const recording = recordingOf([BLOG_WAS, { ...PRICING, route: "/legacy" }]);

    await expect(check(target, recording)).resolves.toMatchObject({
      headline: "next-routes.lock matches this build (2 routes).",
      status: "ok",
    });
  });

  it("passes for any number of paths when the lockfile leaves it open", async () => {
    expect.hasAssertions();

    const target = await makeTarget(OPEN_TEXT);

    await expect(check(target, recordingOf([BLOG_WAS]))).resolves.toMatchObject(
      { status: "ok" },
    );
  });

  it("reports the routes that differ and where the lockfile records them", async () => {
    expect.hasAssertions();

    const target = await makeTarget(LOCKED_TEXT);
    const report = await check(target, recordingOf([BLOG_NOW, PRICING]));

    expect(report).toMatchObject({
      diff: { added: [PRICING], changed: [{ now: BLOG_NOW, was: BLOG_WAS }] },
      headline: "next-routes.lock does not match this build: 3 routes differ.",
      status: "drift",
    });
    expect(report.findings.at(0)).toMatchObject({ line: SECOND_LINE });
  });

  it("asks for a lockfile when there is none", async () => {
    expect.hasAssertions();

    const target = await makeTarget();

    await expect(check(target, recordingOf([PRICING]))).resolves.toMatchObject({
      headline: "next-routes.lock does not exist yet.",
      status: "missing",
    });
  });

  it("names the line of a lockfile it cannot read", async () => {
    expect.hasAssertions();

    const target = await makeTarget(`${LOCKED_TEXT}not a route\n`);

    await expect(check(target, recordingOf([PRICING]))).resolves.toMatchObject({
      headline:
        'Cannot read next-routes.lock:4: expected "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]".',
      status: "error",
    });
  });
});

describe(update, () => {
  it("writes the routes of the build as a new lockfile", async () => {
    expect.hasAssertions();

    const target = await makeTarget();
    const recording = recordingOf([PRICING]);
    const report = await update(target, recording);

    expect(report).toMatchObject({
      headline: "Wrote next-routes.lock (1 route). Commit it.",
      status: "ok",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(PRICING_TEXT);
  });

  it("says so when the lockfile already had these routes", async () => {
    expect.hasAssertions();

    const target = await makeTarget(PRICING_TEXT.replaceAll("\n", "\r\n"));
    const report = await update(target, recordingOf([PRICING]));

    expect(report.headline).toBe(
      "next-routes.lock is already up to date (1 route).",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(PRICING_TEXT);
  });

  it("keeps a path count that the lockfile leaves open", async () => {
    expect.hasAssertions();

    const target = await makeTarget(OPEN_TEXT);
    const report = await update(target, recordingOf([BLOG_WAS]));

    expect(report.headline).toBe(
      "next-routes.lock is already up to date (1 route).",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(OPEN_TEXT);
  });
});

describe("update of a lockfile that differs", () => {
  it("reports what changed in the lockfile", async () => {
    expect.hasAssertions();

    const target = await makeTarget(LOCKED_TEXT);
    const report = await update(target, recordingOf([BLOG_NOW, PRICING]));

    expect(report).toMatchObject({
      diff: { added: [PRICING], changed: [{ now: BLOG_NOW, was: BLOG_WAS }] },
      headline: "Updated next-routes.lock with 3 changes. Commit it.",
      status: "ok",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(
      serializeLockfile([BLOG_NOW, PRICING]),
    );
  });

  it("replaces a lockfile it cannot read", async () => {
    expect.hasAssertions();

    const target = await makeTarget("<<<<<<< HEAD\n");
    const report = await update(target, recordingOf([PRICING]));

    expect(report.headline).toBe(
      "Wrote next-routes.lock (1 route). Commit it.",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(PRICING_TEXT);
  });
});
