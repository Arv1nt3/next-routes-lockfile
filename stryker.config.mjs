const FULL_SCORE = 100;

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
const config = {
  // The report lists the mutants; the tests that ran against them add nothing.
  clearTextReporter: { logTests: false },
  // What decides the result of a run, and what a person reads about it. Whole
  // folders, so a module added to one of them is covered from its first day.
  mutate: [
    "src/core/*.{ts,mts,cts}",
    "src/report/*.{ts,mts,cts}",
    "!src/**/*.test.{ts,mts,cts}",
    "!src/**/*.fixtures.{ts,mts,cts}",
  ],
  plugins: ["@stryker-mutator/vitest-runner"],
  reporters: ["clear-text", "progress"],
  testRunner: "vitest",
  thresholds: { break: FULL_SCORE, high: FULL_SCORE, low: FULL_SCORE },
  // Stryker's tsconfig preprocessor needs the TypeScript 5 compiler API, which
  // TypeScript 7 no longer ships. Pointing it at a file that does not exist
  // skips that step; the sandbox keeps the real tsconfig.json untouched.
  tsconfigFile: "tsconfig.stryker.json",
};

export default config;
