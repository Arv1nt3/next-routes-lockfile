import process from "node:process";

/** What the reporter reads of one test. Vitest's `TestCase` has all of it. */
interface ReportedTest {
  /** The names of its suites and its own, joined with " > ". */
  readonly fullName: string;
  readonly options: {
    readonly fails: boolean | undefined;
    readonly mode: string;
  };
  readonly attempts: () => readonly { readonly state: string }[];
  readonly result: () => { readonly state: string };
}

/** What the reporter reads of one test file. Vitest's `TestModule` has all of it. */
interface ReportedModule {
  readonly children: { readonly allTests: () => Iterable<ReportedTest> };
  /** Its path from the root of the project. */
  readonly relativeModuleId: string;
}

/** Where the reporter prints the tests it found. */
interface Output {
  readonly write: (text: string) => unknown;
}

/**
 * The one hook of a Vitest reporter that this reporter fills in. Vitest's
 * types are wider, so a configuration accepts it as a `Reporter`.
 */
interface UncheckedTestsReporter {
  readonly onTestRunEnd: (modules: readonly ReportedModule[]) => void;
}

interface Rule {
  readonly applies: (reported: ReportedTest) => boolean;
  readonly reason: string;
}

const EXIT_FAILED = 1;
// The option that passes a test when it fails.
const EXPECTED_FAILURE = "fails";

const passed = (reported: ReportedTest): boolean =>
  reported.result().state === "passed";

// Vitest counts each of these as a test that did not fail. None of them shows
// that the code does what the test says, so the run must not pass.
const RULES: readonly Rule[] = [
  {
    applies: (reported) => reported.options.mode === "todo",
    reason: "unfinished",
  },
  {
    applies: (reported) => reported.result().state === "skipped",
    reason: "skipped",
  },
  {
    applies: (reported) =>
      passed(reported) && reported.options[EXPECTED_FAILURE] === true,
    reason: "passes because it fails",
  },
  {
    applies: (reported) =>
      passed(reported) &&
      reported.attempts().some((attempt) => attempt.state === "failed"),
    reason: "passed only after a failed try",
  },
];

const describeTest = (
  module: ReportedModule,
  reported: ReportedTest,
): string[] => {
  const rule = RULES.find((candidate) => candidate.applies(reported));
  return rule === undefined
    ? []
    : [`  ${module.relativeModuleId} > ${reported.fullName}  (${rule.reason})`];
};

const WHY = `Vitest counts these as tests that did not fail, but none of them showed that
the code works. Let every test run and pass on its first try, or delete it,
then run the tests again.`;

/**
 * Lists the tests of a run that did not check anything: skipped, unfinished,
 * expected to fail, or passed only after a failed try.
 * @param modules - The test files of the run.
 * @returns One line per test, from the first file down.
 */
const findUncheckedTests = (modules: readonly ReportedModule[]): string[] =>
  modules.flatMap((module) =>
    [...module.children.allTests()].flatMap((reported) =>
      describeTest(module, reported),
    ),
  );

/**
 * A Vitest reporter that fails the run when a test did not check anything.
 * It sits next to the default reporter, which still prints the results.
 * @param output - Where to print the tests it found.
 * @returns The reporter.
 */
const uncheckedTestsReporter = (output: Output): UncheckedTestsReporter => ({
  onTestRunEnd: (modules: readonly ReportedModule[]): void => {
    const lines = findUncheckedTests(modules);
    if (lines.length === 0) {
      return;
    }
    output.write(
      `\nThese tests did not check anything:\n\n${lines.join("\n")}\n\n${WHY}\n`,
    );
    process.exitCode = EXIT_FAILED;
  },
});

export { findUncheckedTests, uncheckedTestsReporter };
