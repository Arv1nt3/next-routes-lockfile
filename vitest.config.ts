import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

const FULL = 100;

const config: ViteUserConfig = defineConfig({
  test: {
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
    unstubEnvs: true,
  },
});

export default config;
