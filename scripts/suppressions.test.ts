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
  ["it", "fails"],
  ["test", "skipIf"],
  ["test", "runIf"],
  ["describe", "concurrent", "only"],
  ["suite", "skip"],
  ["bench", "only"],
  // A test function under another name, and what a test is handed.
  ["check", "only"],
  ["context", "skip"],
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

const SWITCHES: readonly string[] = ["skip", "only", "todo", "fails"];
const INDEXED: readonly Case[] = SWITCHES.map((name) => ({
  marker: `["${name}"]`,
  text: `context["${name}"]("does a thing", () => {});`,
}));
// A test function followed by a bracket, whatever is inside the bracket.
const COMPUTED: readonly Case[] = [
  "it",
  "test ",
  "describe",
  "suite",
  "bench",
  dotted(["describe", "concurrent"]),
].map((name) => ({
  marker: `${name}[`,
  text: `${name}[how]("does a thing", run);`,
}));
const RETRY = ["re", "try"].join("");
const OPTIONS: readonly Case[] = [...SWITCHES, RETRY].flatMap((name) => [
  { marker: name, text: `it("does a thing", { ${name}: true }, run);` },
  {
    marker: `"${name}"`,
    text: `it("does a thing", { "${name}": true }, run);`,
  },
  { marker: name, text: `it("does a thing", { timeout: 2, ${name} }, run);` },
]);

const TAGS: readonly Case[] = ["public", "beta", "internal", "alias"].map(
  (tag) => ({ marker: `@${tag}`, text: ` * @${tag}` }),
);

const SKIP = ["sk", "ip"].join("");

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

  it.each<Case>([...INDEXED, ...COMPUTED, ...OPTIONS, ...TAGS])(
    "finds $marker in $text",
    ({ marker, text }) => {
      expect.hasAssertions();

      expect(findSuppressions("src/a.ts", text)).toStrictEqual([
        { file: "src/a.ts", line: 1, marker },
      ]);
    },
  );

  it.each([
    ['it.each([1])("runs %d", () => {});'],
    ["const size = benefit(plan);"],
    ["const fit = bestFit;"],
    ["// prettier formats this file"],
    ['const todo = ["skip", "only", "fails"];'],
    ['    "client-only": "0.0.1",'],
    [" * Never fails: the app built fine."],
    ["The first build is slow, only the first."],
    ["npm install next@beta"],
    ["const skipped = total - ran;"],
  ])("leaves %s alone", (text) => {
    expect.hasAssertions();

    expect(findSuppressions("src/a.ts", text)).toStrictEqual([]);
  });
});

describe("findSuppressions over more than one line", () => {
  it("finds a coverage comment whatever the space between its words", () => {
    expect.hasAssertions();

    const marker = ["v8", "ignore"].join("  \t");

    expect(findSuppressions("src/a.ts", `/* ${marker} start */`)).toStrictEqual(
      [{ file: "src/a.ts", line: 1, marker: spaced(["v8", "ignore"]) }],
    );
  });

  it("finds a coverage comment that is broken over two lines", () => {
    expect.hasAssertions();

    const text = `const one = 1;\n/* ${["v8", "ignore"].join("\n   ")} next */`;

    expect(findSuppressions("src/a.ts", text)).toStrictEqual([
      { file: "src/a.ts", line: 2, marker: spaced(["v8", "ignore"]) },
    ]);
  });

  it("finds an option of a test on a line of its own", () => {
    expect.hasAssertions();

    const text = `it("does a thing", {\n  timeout: 2,\n  ${SKIP}\n}, run);`;

    expect(findSuppressions("src/a.test.ts", text)).toStrictEqual([
      { file: "src/a.test.ts", line: 3, marker: SKIP },
    ]);
  });

  it("finds a test that skips itself, once for each place", () => {
    expect.hasAssertions();

    const text = `it("does a thing", ({ ${SKIP} }) => {\n  ${SKIP} ();\n});`;

    expect(findSuppressions("src/a.test.ts", text)).toStrictEqual([
      { file: "src/a.test.ts", line: 1, marker: SKIP },
      { file: "src/a.test.ts", line: 2, marker: SKIP },
    ]);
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
