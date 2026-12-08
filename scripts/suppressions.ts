/** A place where a check is switched off, or a test is kept from running. */
interface Suppression {
  readonly file: string;
  readonly line: number;
  /** The text that does it, as it is written in the file. */
  readonly marker: string;
}

/** What a search through the files of a repository found. */
interface Scan {
  readonly files: number;
  readonly suppressions: readonly Suppression[];
}

type Words = readonly string[];

/** What a search needs of one match of a pattern. */
interface Match {
  /** The text that matched. */
  readonly 0: string;
  /** Where in the text it starts. */
  readonly index: number;
}

// Every pattern is assembled from its parts, so that neither this file nor
// its tests contain the text they forbid.
const LINT_AND_TYPE_COMMENTS: readonly Words[] = [
  ["oxlint", "disable"],
  ["eslint", "disable"],
  ["@ts", "ignore"],
  ["@ts", "expect", "error"],
  ["@ts", "nocheck"],
  ["prettier", "ignore"],
];

const COVERAGE_AND_MUTATION_COMMENTS: readonly Words[] = [
  ["v8", "ignore"],
  ["c8", "ignore"],
  ["istanbul", "ignore"],
  ["node:coverage", "ignore"],
  ["node:coverage", "disable"],
  ["Stryker", "disable"],
];

// The ways Vitest has to skip a test, to run nothing else, to leave a test
// unfinished, and to pass a test because it fails.
const TEST_SWITCHES = ["skip", "skipIf", "runIf", "todo", "only", "fails"].join(
  "|",
);
// A test that passes on a later try passed because it was run again.
const OPTION_SWITCHES = [TEST_SWITCHES, "retry"].join("|");
const TEST_ALIASES = ["xit", "xtest", "xdescribe", "fit", "fdescribe"].join(
  "|",
);
const TEST_FUNCTIONS = ["it", "test", "describe", "suite", "bench"].join("|");
// The tags that keep knip from reporting an export that nothing uses.
const UNUSED_EXPORT_TAGS = ["public", "beta", "internal", "alias"].join("|");

const QUOTE = "[\"'`]";
// Where a member of an object starts: after its brace, after the member
// before it, or on a line of its own.
const MEMBER_START = String.raw`(?<=(?:[{,]|^)\s*)`;

const dashed = LINT_AND_TYPE_COMMENTS.map((words) => words.join("-"));
// The tools that read these comments accept any space between the words, a
// line break too.
const spaced = COVERAGE_AND_MUTATION_COMMENTS.map((words) =>
  words.join(String.raw`\s+`),
);
// A switch is a property of a test function, whatever that function is
// called in the file and however long the chain before it.
const switchedTest = String.raw`[\w$.]*\.(?:${TEST_SWITCHES})\b`;
const indexedTest = String.raw`\[\s*${QUOTE}(?:${TEST_SWITCHES})${QUOTE}\s*\]`;
// A computed member of a test function reaches any switch, also one whose
// name is put together only when the file runs.
const computedTest = String.raw`(?<![\w$.])(?:${TEST_FUNCTIONS})(?:\.[\w$]+)*\s*\[`;
// The options of a test take the same switches by name, and what a test is
// handed has a function that skips it.
const optionOfTest = String.raw`${MEMBER_START}(?:${OPTION_SWITCHES})(?=\s*[:,}])`;
const quotedOptionOfTest = String.raw`${MEMBER_START}${QUOTE}(?:${OPTION_SWITCHES})${QUOTE}(?=\s*:)`;
const skippingCall = String.raw`\bskip(?=\s*\()`;
const aliasedTest = String.raw`\b(?:${TEST_ALIASES})(?=\s*\()`;
// Knip takes every word after an @ in a comment as a tag, wherever the word
// stands: after a line comment, or after a block comment that is still open.
const IN_COMMENT = String.raw`(?<=\/\/[^\n]*|\/\*(?:(?!\*\/)[\s\S])*)`;
const unusedExportTag = String.raw`(?=@)${IN_COMMENT}@(?:${UNUSED_EXPORT_TAGS})\b`;

/** Patterns, and the files in which what they match switches a check off. */
interface Scope {
  readonly holds: (file: string) => boolean;
  readonly patterns: readonly string[];
}

// The tests and their helpers, and everything the integration tests run.
const TEST_FILE =
  /^(?:(?:src|scripts)\/.+\.(?:test|fixtures)\.[cm]?ts|integration\/.+)$/u;
// The files knip reads.
const CODE_FILE = /\.[cm]?[jt]sx?$/u;

const SCOPES: readonly Scope[] = [
  // The tools read these comments in any file they are given.
  { holds: () => true, patterns: [...dashed, ...spaced] },
  // Outside the tests the same words are a key of a workflow, an option of
  // a query or a word in a sentence.
  {
    holds: (file) => TEST_FILE.test(file),
    patterns: [
      switchedTest,
      indexedTest,
      computedTest,
      optionOfTest,
      quotedOptionOfTest,
      skippingCall,
      aliasedTest,
    ],
  },
  { holds: (file) => CODE_FILE.test(file), patterns: [unusedExportTag] },
];

const forbiddenIn = (file: string): RegExp =>
  new RegExp(
    SCOPES.filter((scope) => scope.holds(file))
      .flatMap((scope) => scope.patterns)
      .join("|"),
    "gmu",
  );

const LINE_BREAK = "\n";
const WHITE_SPACE = /\s+/gu;

// Lines are counted from one, so the line of a place is the number of lines
// that end before it, plus its own.
const lineAt = (text: string, index: number): number =>
  text.slice(0, index).split(LINE_BREAK).length;

/**
 * Finds the suppressions in one file. The whole text is searched at once, so
 * that a comment broken over two lines is found too.
 * @param file - Path of the file from the root of the repository, with
 * forward slashes, as it should be reported. It says what the file can hold.
 * @param text - Its content.
 * @returns What was found, from the top of the file down.
 */
const findSuppressions = (file: string, text: string): Suppression[] =>
  Array.from(text.matchAll(forbiddenIn(file)), (found: Match) => ({
    file,
    line: lineAt(text, found.index),
    marker: found[0].replaceAll(WHITE_SPACE, " "),
  }));

const ONE_FILE = 1;

const WHY = `The gates only mean something when nothing opts out of them. Change the code
so that the check passes, and let every test run.`;

/**
 * Words the result of a scan for the person who ran it.
 * @param scan - What the scan found.
 * @returns The text to print.
 */
const describeScan = (scan: Scan): string => {
  if (scan.suppressions.length === 0) {
    const files =
      scan.files === ONE_FILE ? "1 file" : `${String(scan.files)} files`;
    return `No suppression comments and no skipped tests in ${files}.\n`;
  }
  const places = scan.suppressions.map(
    (found) => `  ${found.file}:${String(found.line)}  ${found.marker}`,
  );
  return `These places switch a check off or keep a test from running:\n\n${places.join("\n")}\n\n${WHY}\n`;
};

export { describeScan, findSuppressions };
export type { Suppression };
