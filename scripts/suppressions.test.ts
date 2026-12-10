import type { Case, Placed } from "./suppressions.fixtures.ts";
import {
  HARMLESS_ELSEWHERE,
  HARMLESS_IN_TEST_FILES,
  IN_COMMENTS_OF_CODE,
  IN_EVERY_FILE,
  IN_OTHER_COMMENTS,
  IN_TEST_FILES,
  NOT_TESTS,
  PATHS,
  SKIP,
  TAGGED,
  dashed,
  dotted,
  spaced,
} from "./suppressions.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import { describeScan, findSuppressions } from "./suppressions.ts";

vi.setConfig({ testTimeout: 1000 });

const TEST_FILE = "src/a.test.ts";
const CODE_FILE = "src/a.ts";
const FOCUSED = `${dotted(["it", "only"])}("runs", () => {});`;

describe(findSuppressions, () => {
  it.each<Case>(IN_TEST_FILES)("finds $marker in $text", ({ marker, text }) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST_FILE, text)).toStrictEqual([
      { file: TEST_FILE, line: 1, marker },
    ]);
  });

  it.each<Case>(IN_EVERY_FILE)(
    "finds $marker in a file of any kind",
    ({ marker, text }) => {
      expect.hasAssertions();

      expect(
        ["README.md", CODE_FILE, TEST_FILE].map((file) =>
          findSuppressions(file, text),
        ),
      ).toStrictEqual([
        [{ file: "README.md", line: 1, marker }],
        [{ file: CODE_FILE, line: 1, marker }],
        [{ file: TEST_FILE, line: 1, marker }],
      ]);
    },
  );

  it.each<Case>(IN_COMMENTS_OF_CODE)(
    "finds $marker in $text",
    ({ marker, text }) => {
      expect.hasAssertions();

      expect(findSuppressions(CODE_FILE, text)).toStrictEqual([
        { file: CODE_FILE, line: 1, marker },
      ]);
    },
  );

  it.each(HARMLESS_IN_TEST_FILES)("leaves %s alone in a test", (text) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST_FILE, text)).toStrictEqual([]);
  });

  it.each<Placed>(HARMLESS_ELSEWHERE)(
    "leaves $text alone in $file",
    ({ file, text }) => {
      expect.hasAssertions();

      expect(findSuppressions(file, text)).toStrictEqual([]);
    },
  );
});

describe("findSuppressions in the comments of other kinds of files", () => {
  it.each<Case & Placed>(IN_OTHER_COMMENTS)(
    "finds $marker in $text in $file",
    ({ file, marker, text }) => {
      expect.hasAssertions();

      expect(findSuppressions(file, text)).toStrictEqual([
        { file, line: text.split("\n").length, marker },
      ]);
    },
  );

  it("leaves a hash alone outside a file of YAML", () => {
    expect.hasAssertions();

    const text = `# ${dashed(["prettier", "ignore"])}`;

    expect(findSuppressions("README.md", text)).toStrictEqual([]);
  });
});

describe("the files findSuppressions looks for tests in", () => {
  it.each(PATHS.tests)("finds a focused test in %s", (file) => {
    expect.hasAssertions();

    expect(findSuppressions(file, FOCUSED)).toStrictEqual([
      { file, line: 1, marker: dotted(["it", "only"]) },
    ]);
  });

  it.each(NOT_TESTS)("leaves the same text alone in %s", (file) => {
    expect.hasAssertions();

    expect(findSuppressions(file, FOCUSED)).toStrictEqual([]);
  });
});

describe("the files findSuppressions looks for tags of knip in", () => {
  it.each([...PATHS.code, TEST_FILE, CODE_FILE])(
    "finds a tag in a comment of %s",
    (file) => {
      expect.hasAssertions();

      expect(findSuppressions(file, TAGGED.text)).toStrictEqual([
        { file, line: 1, marker: TAGGED.marker },
      ]);
    },
  );

  it.each(PATHS.other)("leaves a tag alone in %s", (file) => {
    expect.hasAssertions();

    expect(findSuppressions(file, TAGGED.text)).toStrictEqual([]);
  });

  it("finds a tag on a later line of a comment, and not after its end", () => {
    expect.hasAssertions();

    const tag = TAGGED.marker;
    const text = `/**\n * Reads.\n * ${tag}\n */\nconst name = "${tag}";\n// ${tag}`;

    expect(findSuppressions(CODE_FILE, text)).toStrictEqual([
      { file: CODE_FILE, line: 3, marker: tag },
      { file: CODE_FILE, line: 6, marker: tag },
    ]);
  });
});

describe("findSuppressions over more than one line", () => {
  it("finds a coverage comment whatever the space between its words", () => {
    expect.hasAssertions();

    const marker = ["v8", "ignore"].join("  \t");

    expect(findSuppressions(CODE_FILE, `/* ${marker} start */`)).toStrictEqual([
      { file: CODE_FILE, line: 1, marker: spaced(["v8", "ignore"]) },
    ]);
  });

  it("finds a coverage comment that is broken over two lines", () => {
    expect.hasAssertions();

    const text = `const one = 1;\n/* ${["v8", "ignore"].join("\n   ")} next */`;

    expect(findSuppressions(CODE_FILE, text)).toStrictEqual([
      { file: CODE_FILE, line: 2, marker: spaced(["v8", "ignore"]) },
    ]);
  });

  it("finds an option of a test on a line of its own", () => {
    expect.hasAssertions();

    const text = `it("does a thing", {\n  timeout: 2,\n  ${SKIP}\n}, run);`;

    expect(findSuppressions(TEST_FILE, text)).toStrictEqual([
      { file: TEST_FILE, line: 3, marker: SKIP },
    ]);
  });

  it("finds a test that skips itself, once for each place", () => {
    expect.hasAssertions();

    const text = `it("does a thing", ({ ${SKIP} }) => {\n  ${SKIP} ();\n});`;

    expect(findSuppressions(TEST_FILE, text)).toStrictEqual([
      { file: TEST_FILE, line: 1, marker: SKIP },
      { file: TEST_FILE, line: 2, marker: SKIP },
    ]);
  });

  it("reports the line of each one, from the top down", () => {
    expect.hasAssertions();

    const text = [
      "const answer = 42;",
      `// ${dashed(["@ts", "ignore"])}`,
      "",
      FOCUSED,
    ].join("\n");

    expect(findSuppressions(TEST_FILE, text)).toStrictEqual([
      { file: TEST_FILE, line: 2, marker: dashed(["@ts", "ignore"]) },
      { file: TEST_FILE, line: 4, marker: dotted(["it", "only"]) },
    ]);
  });
});

const PRETTIER = dashed(["prettier", "ignore"]);
interface LineEnd {
  readonly end: string;
  readonly name: string;
}

// The ends of lines that YAML knows besides a line feed.
const YAML_LINE_ENDS: readonly LineEnd[] = [
  { end: "\r", name: "a carriage return" },
  { end: "\r\n", name: "a carriage return and a line feed" },
];
// Those that JavaScript knows.
const LINE_ENDS: readonly LineEnd[] = [
  ...YAML_LINE_ENDS,
  { end: "\u{2028}", name: "a line separator" },
  { end: "\u{2029}", name: "a paragraph separator" },
];

describe("findSuppressions with other ends of lines", () => {
  it.each(LINE_ENDS)("counts a line at $name", ({ end }) => {
    expect.hasAssertions();

    const text = ["const before = 1;", `// ${PRETTIER}`, "const after = 2;"];

    expect(findSuppressions(CODE_FILE, text.join(end))).toStrictEqual([
      { file: CODE_FILE, line: 2, marker: PRETTIER },
    ]);
  });

  it.each(LINE_ENDS)("ends a comment of code at $name", ({ end }) => {
    expect.hasAssertions();

    const text = ["// a comment", `const word = "${PRETTIER}";`];

    expect(findSuppressions(CODE_FILE, text.join(end))).toStrictEqual([]);
  });

  it.each(YAML_LINE_ENDS)("ends a comment of YAML at $name", ({ end }) => {
    expect.hasAssertions();

    const text = ["# a comment", `key: "${PRETTIER}"`];

    expect(findSuppressions("a.yml", text.join(end))).toStrictEqual([]);
  });
});

describe(describeScan, () => {
  it("says how many files were found clean", () => {
    expect.hasAssertions();

    expect(describeScan({ files: 12, suppressions: [] })).toBe(
      "No suppression comments and no skipped tests in 12 files.\n",
    );
  });

  it("says one file, not one files", () => {
    expect.hasAssertions();

    expect(describeScan({ files: 1, suppressions: [] })).toBe(
      "No suppression comments and no skipped tests in 1 file.\n",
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
