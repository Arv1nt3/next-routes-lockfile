const FULL_SCORE = 100;

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
const config = {
  // The report lists the mutants; the tests that ran against them add nothing.
  clearTextReporter: { logTests: false },
  // Every folder of `src` at any depth, so a module or a folder that is added
  // is covered from its first day. The entry files beside the folders only
  // start things.
  mutate: [
    "src/*/**/*.{ts,mts,cts}",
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
