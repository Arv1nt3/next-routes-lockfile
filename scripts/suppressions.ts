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

const TEST_FUNCTIONS = ["it", "test", "describe", "suite", "bench"].join("|");
const TEST_SWITCHES = ["skip", "skipIf", "runIf", "todo", "only"].join("|");
const TEST_ALIASES = ["xit", "xtest", "xdescribe", "fit", "fdescribe"].join(
  "|",
);

const dashed = LINT_AND_TYPE_COMMENTS.map((words) => words.join("-"));
// The tools that read these comments accept any space between the words.
const spaced = COVERAGE_AND_MUTATION_COMMENTS.map((words) =>
  words.join(String.raw`\s+`),
);
// A switch may close a longer chain, after `concurrent` for example.
const switchedTest = String.raw`\b(?:${TEST_FUNCTIONS})(?:\.\w+)*\.(?:${TEST_SWITCHES})\b`;
const aliasedTest = String.raw`\b(?:${TEST_ALIASES})(?=\s*\()`;

const FORBIDDEN = new RegExp(
  [...dashed, ...spaced, switchedTest, aliasedTest].join("|"),
  "u",
);

const FIRST_LINE = 1;

/**
 * Finds the suppressions in one file, at most one per line.
 * @param file - Path of the file, as it should be reported.
 * @param text - Its content.
 * @returns What was found, from the top of the file down.
 */
const findSuppressions = (file: string, text: string): Suppression[] =>
  text.split("\n").flatMap((content, index) => {
    const found = FORBIDDEN.exec(content);
    return found === null
      ? []
      : [{ file, line: index + FIRST_LINE, marker: found[0] }];
  });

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
