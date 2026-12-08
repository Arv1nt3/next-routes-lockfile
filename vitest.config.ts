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
      include: ["src/**/*.ts", "scripts/**/*.ts"],
      provider: "v8",
      thresholds: {
        branches: FULL,
        functions: FULL,
        lines: FULL,
        statements: FULL,
      },
    },
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    // Vitest still picks its own reporters, such as the annotations in GitHub
    // Actions. This one fails a run in which a test checked nothing.
    reporters: [
      ...configDefaults.reporters,
      uncheckedTestsReporter(process.stderr),
    ],
    unstubEnvs: true,
  },
});

export default config;
