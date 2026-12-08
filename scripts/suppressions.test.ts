import { describe, expect, it, vi } from "vitest";
import { describeScan, findSuppressions } from "./suppressions.ts";

vi.setConfig({ testTimeout: 1000 });

interface Case {
  readonly marker: string;
  readonly text: string;
}

// The samples are joined from parts for the reason the patterns are: this
// file must pass the check it tests.
const dashed = (words: readonly string[]): string => words.join("-");
const spaced = (words: readonly string[]): string => words.join(" ");
const dotted = (words: readonly string[]): string => words.join(".");

const DASHED: readonly (readonly string[])[] = [
  ["oxlint", "disable"],
  ["eslint", "disable"],
  ["@ts", "ignore"],
  ["@ts", "expect", "error"],
  ["@ts", "nocheck"],
  ["prettier", "ignore"],
];
const COMMENTS: readonly Case[] = DASHED.map((words) => ({
  marker: dashed(words),
  text: `  // ${dashed(words)}-next-line`,
}));

const SPACED: readonly (readonly string[])[] = [
  ["v8", "ignore"],
  ["c8", "ignore"],
  ["istanbul", "ignore"],
  ["node:coverage", "ignore"],
  ["node:coverage", "disable"],
  ["Stryker", "disable"],
];
const COVERAGE_COMMENTS: readonly Case[] = SPACED.map((words) => ({
  marker: spaced(words),
  text: `/* ${spaced(words)} next */`,
}));

const DOTTED: readonly (readonly string[])[] = [
  ["it", "skip"],
  ["it", "only"],
  ["it", "todo"],
  ["test", "skipIf"],
  ["test", "runIf"],
  ["describe", "concurrent", "only"],
  ["suite", "skip"],
  ["bench", "only"],
];
const TESTS: readonly Case[] = DOTTED.map((words) => ({
  marker: dotted(words),
  text: `${dotted(words)}("does a thing", () => {});`,
}));

const ALIASES: readonly Case[] = [
  "xit",
  "xtest",
  "xdescribe",
  "fit",
  "fdescribe",
].map((name) => ({ marker: name, text: `${name} ("does a thing");` }));

describe(findSuppressions, () => {
  it.each<Case>([...COMMENTS, ...COVERAGE_COMMENTS, ...TESTS, ...ALIASES])(
    "finds $marker",
    ({ marker, text }) => {
      expect.hasAssertions();

      expect(findSuppressions("src/a.ts", text)).toStrictEqual([
        { file: "src/a.ts", line: 1, marker },
      ]);
    },
  );

  it("finds a coverage comment whatever the space between its words", () => {
    expect.hasAssertions();

    const marker = ["v8", "ignore"].join("  \t");

    expect(findSuppressions("src/a.ts", `/* ${marker} start */`)).toStrictEqual(
      [{ file: "src/a.ts", line: 1, marker }],
    );
  });

  it.each([
    ['it.each([1])("runs %d", () => {});'],
    ["await submit.only(form);"],
    ["const size = benefit(plan);"],
    ["const fit = bestFit;"],
    ["// prettier formats this file"],
    ['const todo = ["skip", "only"];'],
  ])("leaves %s alone", (text) => {
    expect.hasAssertions();

    expect(findSuppressions("src/a.ts", text)).toStrictEqual([]);
  });

  it("reports the line of each one, from the top down", () => {
    expect.hasAssertions();

    const text = [
      "const answer = 42;",
      `// ${dashed(["@ts", "ignore"])}`,
      "",
      `${dotted(["it", "only"])}("runs", () => {});`,
    ].join("\n");

    expect(findSuppressions("src/a.test.ts", text)).toStrictEqual([
      { file: "src/a.test.ts", line: 2, marker: dashed(["@ts", "ignore"]) },
      { file: "src/a.test.ts", line: 4, marker: dotted(["it", "only"]) },
    ]);
  });
});

describe(describeScan, () => {
  it("says how many files were found clean", () => {
    expect.hasAssertions();

    expect(describeScan({ files: 12, suppressions: [] })).toBe(
      "No suppression comments and no skipped tests in 12 files.\n",
    );
  });

  it("lists every place and says what to do about them", () => {
    expect.hasAssertions();

    const text = describeScan({
      files: 12,
      suppressions: [
        { file: "src/a.ts", line: 3, marker: "first" },
        { file: "src/b.test.ts", line: 10, marker: "second" },
      ],
    });

    expect(text).toContain(
      "\n\n  src/a.ts:3  first\n  src/b.test.ts:10  second\n\n",
    );
    expect(text).toContain("Change the code\nso that the check passes");
  });
});
