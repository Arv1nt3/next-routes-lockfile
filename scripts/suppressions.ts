import { sourceOf, yamlSource } from "./source-text.ts";
import { testControls } from "./test-structure.ts";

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
const LINT_COMMENTS: readonly Words[] = [
  ["oxlint", "disable"],
  ["eslint", "disable"],
  ["prettier", "ignore"],
];

// TypeScript reads the name of a pragma in any case, so that one written in
// capitals switches off the checks of a file just as well. Its other comments
// are taken in any case too, should a later version read them so.
const TYPE_COMMENTS: readonly Words[] = [
  ["@ts", "ignore"],
  ["@ts", "expect", "error"],
  ["@ts", "nocheck"],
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

// An address: its scheme, or the quote of a string that starts with an
// address without one, `//`, and what follows up to a space or a quote.
const ADDRESS = String.raw`(?:[A-Za-z][\w+.-]*:|${QUOTE})\/\/(?:(?!${QUOTE})\S)*`;
// The characters that end a line in JavaScript.
const LINE_END = String.raw`\n\r\u{2028}\u{2029}`;

// The comments in which a word can stand: one that runs to the end of its
// line, or one of code or of HTML that has not ended yet. Slashes after a
// colon start no comment: they are part of an address such as `https://` or
// `file:///`. Nor do slashes right after a quote, which start a string such
// as `"//cdn.example.test"`: Prettier puts a space between a string and a
// comment after it. Nor do slashes in the rest of an address, whose path can
// hold two in a row, as in `https://example.test/a//b`, or a slash and a
// star, as in a query. A comment after the address still starts after its
// space or quote.
const LINE_COMMENT = String.raw`(?<![:/])(?<!${QUOTE})(?<!${ADDRESS})\/\/[^${LINE_END}]*`;
const BLOCK_COMMENT = String.raw`(?<!${ADDRESS})\/\*(?:(?!\*\/)[\s\S])*`;
const HTML_COMMENT = String.raw`<!--(?:(?!-->)[\s\S])*`;
// YAML ends a line only at a line feed or a carriage return.
const HASH_COMMENT = String.raw`(?<!\S)#[^\n\r]*`;

const inComment = (...comments: readonly string[]): string =>
  String.raw`(?<=${comments.join("|")})`;

const SMALL_LETTER = /[a-z]/gu;

// Matches words written in small letters in any mix of capitals and small
// letters.
const anyCase = (words: string): string =>
  words.replaceAll(
    SMALL_LETTER,
    (letter) => `[${letter.toUpperCase()}${letter}]`,
  );

const directives = [
  ...LINT_COMMENTS.map((words) => words.join("-")),
  ...TYPE_COMMENTS.map((words) => anyCase(words.join("-"))),
  // The tools that read these comments accept any space between the words,
  // a line break too.
  ...COVERAGE_AND_MUTATION_COMMENTS.map((words) => words.join(String.raw`\s+`)),
].join("|");
// The tools read these words only in a comment, so the same words in a
// sentence or a string are left alone. Looking ahead first keeps the search
// for the start of a comment to the places where the words stand.
const directiveIn = (...comments: readonly string[]): string =>
  String.raw`(?=${directives})${inComment(...comments)}(?:${directives})`;
// A switch is a member of a test function, after any chain of members, as in
// `describe.concurrent`. A test function under another name is caught when
// the tests run: Vitest refuses a focused test, and the reporter of this
// repository fails a run in which a test did not run in full.
const switchedTest = String.raw`(?<![\w$.])(?:${TEST_FUNCTIONS})(?:\.[\w$]+)*\.(?:${TEST_SWITCHES})\b`;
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
// stands in the comment.
const unusedExportTag = String.raw`(?=@)${inComment(LINE_COMMENT, BLOCK_COMMENT)}@(?:${UNUSED_EXPORT_TAGS})\b`;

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
// The files in which a comment starts with a hash, and that Prettier reads.
const YAML_FILE = /\.ya?ml$/u;

const TEST_PATTERNS = [
  switchedTest,
  computedTest,
  optionOfTest,
  quotedOptionOfTest,
  skippingCall,
  aliasedTest,
];

const SCOPES: readonly Scope[] = [
  // The tools read these comments in any file they are given. Markdown takes
  // comments of HTML, and comments of code in its blocks of code.
  {
    holds: () => true,
    patterns: [directiveIn(LINE_COMMENT, BLOCK_COMMENT, HTML_COMMENT)],
  },
  {
    holds: (file) => YAML_FILE.test(file),
    patterns: [directiveIn(HASH_COMMENT)],
  },
  // Outside the tests the same words are a key of a workflow, an option of
  // a query or a word in a sentence.
  {
    holds: (file) => TEST_FILE.test(file),
    patterns: TEST_PATTERNS,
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

// The ends of lines that JavaScript knows, a carriage return and a line feed
// together counting as one, as editors count them.
const LINE_BREAK = /\r\n|[\n\r\u{2028}\u{2029}]/u;
const WHITE_SPACE = /\s+/gu;

// Lines are counted from one, so the line of a place is the number of lines
// that end before it, plus its own.
const lineAt = (text: string, index: number): number =>
  text.slice(0, index).split(LINE_BREAK).length;

const commentsOnly = new RegExp(
  [directives, `@(?:${UNUSED_EXPORT_TAGS})\\b`].join("|"),
  "gu",
);
const choice = (pattern: string): ((name: string) => boolean) => {
  const words = new Set(pattern.split("|"));
  return (name) => words.has(name);
};
const switches = {
  alias: choice(TEST_ALIASES),
  modifier: choice(TEST_SWITCHES),
  option: choice(OPTION_SWITCHES),
  test: TEST_FUNCTIONS.split("|"),
};

const inComments = (
  text: string,
  comments: readonly { readonly start: number; readonly end: number }[],
): Match[] => {
  const found: Match[] = [];
  for (const { start, end } of comments) {
    for (const match of text.slice(start, end).matchAll(commentsOnly)) {
      found.push({ 0: match[0], index: start + match.index });
    }
  }
  return found;
};

const matches = (file: string, text: string): Match[] => {
  const source = CODE_FILE.test(file) ? sourceOf(file, text) : undefined;
  if (source === undefined) {
    const input = YAML_FILE.test(file) ? yamlSource(text) : text;
    return [...input.matchAll(forbiddenIn(file))];
  }
  const found = inComments(text, source.comments);
  if (TEST_FILE.test(file)) {
    found.push(...testControls(text, source.nodes, switches));
  }
  return found.toSorted((left, right) => left.index - right.index);
};

/**
 * Finds the suppressions in one file. The whole text is searched at once, so
 * that a comment broken over two lines is found too.
 * @param file - Path of the file from the root of the repository, with
 * forward slashes, as it should be reported. It says what the file can hold.
 * @param text - Its content.
 * @returns What was found, from the top of the file down.
 */
const findSuppressions = (file: string, text: string): Suppression[] =>
  matches(file, text).map((found) => ({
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
