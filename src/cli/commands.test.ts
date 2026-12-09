import {
  BLOG_NOW,
  BLOG_WAS,
  LOCKED_TEXT,
  PRICING,
} from "../report/report.fixtures.js";
import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTarget } from "./commands.fixtures.js";
import { recordingOf } from "../build/project.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const SECOND_LINE = 2;
const PRICING_TEXT = "# next-routes-lockfile format 1\n/pricing static\n";
// The blog of the fixtures, recorded with any number of paths.
const OPEN_TEXT =
  "# next-routes-lockfile format 1\n/blog/[slug] isr revalidate=300 paths=*\n";
const NEWER_TEXT = "# next-routes-lockfile format 2\n/pricing static v2\n";
// A lockfile as Git leaves it when two branches changed the same line. One
// side left the number of paths open.
const CONFLICT_TEXT = `# next-routes-lockfile format 1
<<<<<<< HEAD
/blog/[slug] isr revalidate=300 paths=*
=======
/blog/[slug] isr revalidate=300 paths=7
>>>>>>> feature
`;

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
});

describe("check of a lockfile it cannot use", () => {
  it("names the line of a lockfile it cannot read", async () => {
    expect.hasAssertions();

    const target = await makeTarget(`${LOCKED_TEXT}not a route\n`);

    await expect(check(target, recordingOf([PRICING]))).resolves.toMatchObject({
      accept: "npx next-routes-lockfile update",
      headline:
        'Cannot read next-routes.lock:4: expected "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]".',
      status: "error",
    });
  });

  it("offers no command for a lockfile of a newer format", async () => {
    expect.hasAssertions();

    const target = await makeTarget(NEWER_TEXT);

    await expect(check(target, recordingOf([PRICING]))).resolves.toMatchObject({
      accept: undefined,
      headline:
        'Cannot read next-routes.lock:1: unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1.',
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
});

describe("update of a lockfile with the routes of the build", () => {
  it("leaves a lockfile alone when it differs only in its line endings", async () => {
    expect.hasAssertions();

    const checkedOut = PRICING_TEXT.replaceAll("\n", "\r\n");
    const target = await makeTarget(checkedOut);
    const report = await update(target, recordingOf([PRICING]));

    expect(report.headline).toBe(
      "next-routes.lock is already up to date (1 route).",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(checkedOut);
  });

  it("writes the lines again in their order when no route changed", async () => {
    expect.hasAssertions();

    const sorted = serializeLockfile([BLOG_WAS, PRICING]);
    const [header = "", blog = "", pricing = ""] = sorted.split("\n");
    const target = await makeTarget(`${header}\n${pricing}\n${blog}\n`);
    const report = await update(target, recordingOf([BLOG_WAS, PRICING]));

    expect(report.headline).toBe(
      "Wrote next-routes.lock again in the form that update writes (2 routes), with no route changed. Commit it.",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(sorted);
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
});

describe("update of a lockfile it cannot read", () => {
  it("writes the lockfile again and says so", async () => {
    expect.hasAssertions();

    const target = await makeTarget("<<<<<<< HEAD\n");
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({
      headline:
        "Wrote next-routes.lock again (1 route), because its line 1 could not be read. Commit it.",
      status: "ok",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(PRICING_TEXT);
  });

  it("keeps a path count that a readable line leaves open", async () => {
    expect.hasAssertions();

    const target = await makeTarget(CONFLICT_TEXT);
    const report = await update(target, recordingOf([BLOG_WAS]));

    expect(report.headline).toBe(
      "Wrote next-routes.lock again (1 route), because its line 2 could not be read. Commit it.",
    );
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(OPEN_TEXT);
  });

  it("leaves a lockfile of a newer format as it is", async () => {
    expect.hasAssertions();

    const target = await makeTarget(NEWER_TEXT);
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({
      accept: undefined,
      headline:
        'Cannot read next-routes.lock:1: unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1.',
      status: "error",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(NEWER_TEXT);
  });

  it("leaves a lockfile that an editor saved as UTF-16 as it is", async () => {
    expect.hasAssertions();

    const target = await makeTarget();
    const text = `\u{FEFF}${NEWER_TEXT}`;
    await fs.writeFile(target.file, text, "utf16le");
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ accept: undefined, status: "error" });
    await expect(fs.readFile(target.file, "utf16le")).resolves.toBe(text);
  });
});
