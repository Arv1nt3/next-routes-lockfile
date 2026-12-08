import { configDefaults, defineConfig } from "vitest/config";
import type { ViteUserConfig } from "vitest/config";
import process from "node:process";
import { uncheckedTestsReporter } from "./scripts/unchecked-tests.ts";

const config: ViteUserConfig = defineConfig({
  test: {
    // A focused test would leave the others out of the run, in CI or not.
    allowOnly: false,
    // Two builds of the same fixture at once would overwrite each other's
    // output, so the files run one after another.
    fileParallelism: false,
    include: ["integration/**/*.test.ts"],
    // Vitest still picks its own reporters, such as the annotations in GitHub
    // Actions. This one fails a run in which a test checked nothing.
    reporters: [
      ...configDefaults.reporters,
      uncheckedTestsReporter(process.stderr),
    ],
  },
});

export default config;
