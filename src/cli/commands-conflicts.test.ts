import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import { BLOG_WAS } from "../report/report.fixtures.js";
import fs from "node:fs/promises";
import { makeTarget } from "./commands.fixtures.js";
import { recordingOf } from "../build/project.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const HEADER = "# next-routes-lockfile format 1";
const STAR = "/blog/[slug] isr revalidate=300 paths=*";
const OURS = "/blog/[slug] isr revalidate=300 paths=1";
const THEIRS = "/blog/[slug] isr revalidate=300 paths=3";
const FIRST = [
  "<<<<<<< ours",
  "/a static",
  "||||||| base",
  "<<<<<<< old",
  "=======",
  "/a dynamic",
  ">>>>>>> theirs",
];
const LAST = [
  "<<<<<<< ours",
  STAR,
  "||||||| base",
  OURS,
  "=======",
  THEIRS,
  ">>>>>>> theirs",
];
const TAIL = [
  "||||||| old",
  OURS,
  "=======",
  STAR,
  ">>>>>>> old",
  "=======",
  THEIRS,
  ">>>>>>> theirs",
];
const SECOND_LINE = 2;
const THREE_PATHS = 3;

const DAMAGED = [
  {
    lines: ["<<<<<<< ours", OURS, "||||||| base", OURS, ...TAIL],
    name: "a tail with an obsolete star",
  },
  {
    lines: [
      "<<<<<<< ours",
      OURS,
      "||||||| base",
      OURS,
      "=======",
      STAR,
      ">>>>>>> old",
      "=======",
      THEIRS,
      ">>>>>>> theirs",
    ],
    name: "a tail with no old base marker",
  },
  {
    lines: [
      ...FIRST,
      "/b static",
      "<<<<<<< ours",
      STAR,
      "||||||| base",
      OURS,
      ...TAIL,
    ],
    name: "a second hunk with an active star",
  },
  {
    lines: [...FIRST, ...LAST],
    name: "a separate complete hunk after a fragment",
  },
] as const;

describe("update when Git splits a conflict across merge bases", () => {
  it.each(DAMAGED)("refuses to infer intent from $name", async ({ lines }) => {
    expect.hasAssertions();

    const text = [HEADER, ...lines, ""].join("\n");
    const target = await makeTarget(text);
    const recording = recordingOf([BLOG_WAS]);
    const report = await update(target, recording);

    expect(report).toMatchObject({ status: "error" });
    expect(report.detail).toContain("paths=*");
    expect(report.accept).toBe("npx next-routes-lockfile update");
    await expect(check(target, recording)).resolves.toStrictEqual(report);
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(text);
  });

  it("keeps the active choice in disjoint whole conflicts", async () => {
    expect.hasAssertions();

    const text = [HEADER, ...LAST, ...LAST, ""].join("\n");
    const target = await makeTarget(text);

    await expect(
      update(target, recordingOf([BLOG_WAS])),
    ).resolves.toMatchObject({ status: "ok" });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(
      [HEADER, STAR, ""].join("\n"),
    );
    await expect(
      check(target, recordingOf([{ ...BLOG_WAS, paths: THREE_PATHS }])),
    ).resolves.toMatchObject({ status: "ok" });
  });

  it("protects the first line of an unclosed hunk", async () => {
    expect.hasAssertions();

    const target = await makeTarget(
      [HEADER, "<<<<<<< ours", STAR, "||||||| base", THEIRS].join("\n"),
    );
    const report = await update(target, recordingOf([BLOG_WAS]));

    expect(report.findings).toMatchObject([{ line: SECOND_LINE }]);
    expect(report.headline).toContain("merge");
  });
});

const THIRD_LINE = 3;

describe("update with a damaged wildcard row", () => {
  it.each([
    "isr revalidate=300.0",
    "isr revalidate=3e+2",
    "isr revalidate=9007199254740993",
    "isr revalidate=60..2",
    "dynamic",
    "unknown",
  ])(
    "protects the choice even after an unrelated error, for %s",
    async (row) => {
      expect.hasAssertions();

      const lines = [HEADER, "# note", `/blog/[slug] ${row} paths=*`, ""];
      const text = lines.join("\n");
      const target = await makeTarget(text);
      const report = await update(target, recordingOf([BLOG_WAS]));

      expect(report.status).toBe("error");
      expect(report.headline).toContain(
        "cannot recover paths=* from this line: ",
      );
      expect(report.findings).toMatchObject([{ line: THIRD_LINE }]);
      await expect(fs.readFile(target.file, "utf8")).resolves.toBe(text);
    },
  );
});
