import { configDefaults, defineConfig } from "vitest/config";
import type { ViteUserConfig } from "vitest/config";
import process from "node:process";
import { uncheckedTestsReporter } from "./scripts/unchecked-tests.ts";

const FULL = 100;

const config: ViteUserConfig = defineConfig({
  test: {
    // A focused test would leave the others out of the run, in CI or not.
    allowOnly: false,
    coverage: {
      // Every kind of TypeScript module without JSX, not only .ts files. The
      // package has no JSX.
      include: ["src/**/*.{ts,mts,cts}", "scripts/**/*.{ts,mts,cts}"],
      provider: "v8",
      thresholds: {
        branches: FULL,
        functions: FULL,
        lines: FULL,
        statements: FULL,
      },
    },
    // A test that asserts nothing passes whatever the code does. The other
    // lenient settings, such as passWithNoTests, retry, bail and
    // dangerouslyIgnoreUnhandledErrors, are strict by default.
    expect: { requireAssertions: true },
    include: ["src/**/*.test.{ts,mts,cts}", "scripts/**/*.test.{ts,mts,cts}"],
    // Vitest still picks its own reporters, such as the annotations in GitHub
    // Actions. This one fails a run in which a test was skipped or left to
    // do, passed because it failed, or passed only when tried again.
    reporters: [
      ...configDefaults.reporters,
      uncheckedTestsReporter(process.stderr),
    ],
    unstubEnvs: true,
  },
});

export default config;
