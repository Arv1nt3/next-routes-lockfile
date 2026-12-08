const FULL_SCORE = 100;

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
const config = {
  // The report lists the mutants; the tests that ran against them add nothing.
  clearTextReporter: { logTests: false },
  // What decides the result of a run, and what a person reads about it.
  mutate: [
    "src/core/classify.ts",
    "src/core/diff.ts",
    "src/core/lockfile.ts",
    "src/report/comment.ts",
    "src/report/github-api.ts",
    "src/report/github.ts",
    "src/report/render.ts",
    "src/report/report.ts",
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
