import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";

vi.setConfig({ testTimeout: 5000 });

const CONFIG = pathToFileURL(
  path.join(import.meta.dirname, "..", "stryker.config.mjs"),
).href;
const FULL_SCORE = 100;

// TypeScript cannot check this file: the type of Stryker's options takes any
// key, so a misspelt option would be ignored without a word. The whole
// configuration is compared instead, so that a key that is added, removed or
// misspelt fails here: one of them could let the mutation run pass without
// its score, mutate nothing or leave mutants out.
describe("the configuration of the mutation run", () => {
  it("breaks below a full score, mutates the core and the report, and leaves nothing out", async () => {
    expect.hasAssertions();

    const loaded: unknown = await import(CONFIG);

    expect(loaded).toHaveProperty("default", {
      clearTextReporter: { logTests: false },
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
      tsconfigFile: "tsconfig.stryker.json",
    });
  });
});
