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
// A tag starts a word. The tag of a version follows the name of its package.
const unusedExportTag = String.raw`(?<![\w/@])@(?:${UNUSED_EXPORT_TAGS})\b`;

const FORBIDDEN = new RegExp(
  [
    ...dashed,
    ...spaced,
    switchedTest,
    indexedTest,
    computedTest,
    optionOfTest,
    quotedOptionOfTest,
    skippingCall,
    aliasedTest,
    unusedExportTag,
  ].join("|"),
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
 * @param file - Path of the file, as it should be reported.
 * @param text - Its content.
 * @returns What was found, from the top of the file down.
 */
const findSuppressions = (file: string, text: string): Suppression[] =>
  Array.from(text.matchAll(FORBIDDEN), (found: Match) => ({
    file,
    line: lineAt(text, found.index),
    marker: found[0].replaceAll(WHITE_SPACE, " "),
  }));

const WHY = `The gates only mean something when nothing opts out of them. Change the code
so that the check passes, and let every test run.`;

/**
 * Words the result of a scan for the person who ran it.
 * @param scan - What the scan found.
 * @returns The text to print.
 */
const describeScan = (scan: Scan): string => {
  if (scan.suppressions.length === 0) {
    return `No suppression comments and no skipped tests in ${String(scan.files)} files.\n`;
  }
  const places = scan.suppressions.map(
    (found) => `  ${found.file}:${String(found.line)}  ${found.marker}`,
  );
  return `These places switch a check off or keep a test from running:\n\n${places.join("\n")}\n\n${WHY}\n`;
};

export { describeScan, findSuppressions };
export type { Suppression };
