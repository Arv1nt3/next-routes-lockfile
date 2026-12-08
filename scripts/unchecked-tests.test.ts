import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  findUncheckedTests,
  uncheckedTestsReporter,
} from "./unchecked-tests.ts";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

interface Outcome {
  readonly attempts?: readonly string[];
  readonly expectedToFail?: boolean;
  readonly mode?: string;
  readonly state?: string;
}

interface State {
  readonly state: string;
}

interface Test {
  readonly attempts: () => readonly State[];
  readonly fullName: string;
  readonly options: {
    readonly fails: boolean | undefined;
    readonly mode: string;
  };
  readonly result: () => State;
}

interface Module {
  readonly children: { readonly allTests: () => readonly Test[] };
  readonly relativeModuleId: string;
}

const EXIT_FAILED = 1;
// The option that passes a test when it fails.
const EXPECTED_FAILURE = "fails";

// A test as Vitest reports it at the end of a run: by default one that ran
// once and passed.
const reported = (name: string, outcome: Outcome = {}): Test => {
  const state = outcome.state ?? "passed";
  const attempts = (outcome.attempts ?? [state]).map((each) => ({
    state: each,
  }));
  return {
    attempts: () => attempts,
    fullName: `suite > ${name}`,
    options: {
      [EXPECTED_FAILURE]: outcome.expectedToFail,
      mode: outcome.mode ?? "run",
    },
    result: () => ({ state }),
  };
};

const moduleOf = (path: string, tests: readonly Test[]): Module => ({
  children: { allTests: () => tests },
  relativeModuleId: path,
});

// The reporter sets the exit code of the process that runs these tests.
const keepExitCode = (): void => {
  const { exitCode } = process;
  onTestFinished(() => {
    process.exitCode = exitCode;
  });
  process.exitCode = 0;
};

describe(findUncheckedTests, () => {
  it("passes over tests that ran once and passed, and tests that failed", () => {
    expect.hasAssertions();

    const modules = [
      moduleOf("src/a.test.ts", [
        reported("passes"),
        reported("fails", { state: "failed" }),
        reported("fails on every try", {
          attempts: ["failed", "failed"],
          state: "failed",
        }),
        reported("is expected to fail and passes", {
          expectedToFail: true,
          state: "failed",
        }),
        reported("runs twice", { attempts: ["passed", "passed"] }),
      ]),
    ];

    expect(findUncheckedTests(modules)).toStrictEqual([]);
  });

  it("names each test that checked nothing, and why", () => {
    expect.hasAssertions();

    const modules = [
      moduleOf("src/a.test.ts", [
        reported("is skipped", { mode: "skip", state: "skipped" }),
        reported("skips itself", { state: "skipped" }),
        reported("is unfinished", { mode: "todo", state: "skipped" }),
      ]),
      moduleOf("src/b.test.ts", [
        reported("fails on purpose", { expectedToFail: true }),
        reported("is flaky", { attempts: ["failed", "passed"] }),
        reported("passes"),
      ]),
    ];

    expect(findUncheckedTests(modules)).toStrictEqual([
      "  src/a.test.ts > suite > is skipped  (skipped)",
      "  src/a.test.ts > suite > skips itself  (skipped)",
      "  src/a.test.ts > suite > is unfinished  (unfinished)",
      "  src/b.test.ts > suite > fails on purpose  (passes because it fails)",
      "  src/b.test.ts > suite > is flaky  (passed only after a failed try)",
    ]);
  });
});

describe(uncheckedTestsReporter, () => {
  it("prints nothing and keeps the exit code when every test checked something", () => {
    expect.hasAssertions();

    keepExitCode();
    const write = vi.fn<(text: string) => void>();
    uncheckedTestsReporter({ write }).onTestRunEnd([
      moduleOf("src/a.test.ts", [reported("passes")]),
    ]);

    expect(write).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(0);
  });

  it("fails the run and says which tests checked nothing", () => {
    expect.hasAssertions();

    keepExitCode();
    const write = vi.fn<(text: string) => void>();
    uncheckedTestsReporter({ write }).onTestRunEnd([
      moduleOf("src/a.test.ts", [
        reported("is skipped", { mode: "skip", state: "skipped" }),
        reported("is unfinished", { mode: "todo", state: "skipped" }),
      ]),
    ]);

    expect(write).toHaveBeenCalledExactlyOnceWith(
      `
These tests did not check anything:

  src/a.test.ts > suite > is skipped  (skipped)
  src/a.test.ts > suite > is unfinished  (unfinished)

Vitest counts these as tests that did not fail, but none of them showed that
the code works. Let every test run and pass on its first try, or delete it,
then run the tests again.
`,
    );
    expect(process.exitCode).toBe(EXIT_FAILED);
  });
});
