import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

const config: ViteUserConfig = defineConfig({
  test: {
    // Two builds of the same fixture at once would overwrite each other's
    // output, so the files run one after another.
    fileParallelism: false,
    include: ["integration/**/*.test.ts"],
  },
});

export default config;
