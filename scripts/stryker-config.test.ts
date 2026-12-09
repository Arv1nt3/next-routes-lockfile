import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";

vi.setConfig({ testTimeout: 5000 });

const CONFIG = pathToFileURL(
  path.join(import.meta.dirname, "..", "stryker.config.mjs"),
).href;
const FULL_SCORE = 100;
const MUTATE = [
  "src/*/**/*.{ts,mts,cts}",
  "!src/**/*.test.{ts,mts,cts}",
  "!src/**/*.fixtures.{ts,mts,cts}",
];
// A pattern that takes files out again.
const NOT = "!";

interface Sample {
  readonly file: string;
  readonly mutated: boolean;
}

// Stryker matches the patterns as `path.matchesGlob` does, with forward
// slashes on every system.
const matchesAny = (file: string, patterns: readonly string[]): boolean =>
  patterns.some((pattern) => path.posix.matchesGlob(file, pattern));

const isMutated = (file: string): boolean =>
  matchesAny(
    file,
    MUTATE.filter((pattern) => !pattern.startsWith(NOT)),
  ) &&
  !matchesAny(
    file,
    MUTATE.filter((pattern) => pattern.startsWith(NOT)).map((pattern) =>
      pattern.slice(NOT.length),
    ),
  );

// TypeScript cannot check this file: the type of Stryker's options takes any
// key, so a misspelt option would be ignored without a word. The whole
// configuration is compared instead, so that a key that is added, removed or
// misspelt fails here: one of them could let the mutation run pass without
// its score, mutate nothing or leave mutants out.
describe("the configuration of the mutation run", () => {
  it("breaks below a full score, mutates every folder of the source, and leaves nothing out", async () => {
    expect.hasAssertions();

    const loaded: unknown = await import(CONFIG);

    expect(loaded).toHaveProperty("default", {
      clearTextReporter: { logTests: false },
      mutate: MUTATE,
      plugins: ["@stryker-mutator/vitest-runner"],
      reporters: ["clear-text", "progress"],
      testRunner: "vitest",
      thresholds: { break: FULL_SCORE, high: FULL_SCORE, low: FULL_SCORE },
      tsconfigFile: "tsconfig.stryker.json",
    });
  });

  it.each<Sample>([
    { file: "src/core/lockfile.ts", mutated: true },
    { file: "src/core/nested/item.ts", mutated: true },
    { file: "src/cli/deeper/still/args.mts", mutated: true },
    { file: "src/report/render.cts", mutated: true },
    { file: "src/bin.ts", mutated: false },
    { file: "src/core/lockfile.test.ts", mutated: false },
    { file: "src/core/nested/item.test.mts", mutated: false },
    { file: "src/core/nested/item.fixtures.cts", mutated: false },
    { file: "scripts/next-matrix.ts", mutated: false },
  ])("mutates $file: $mutated", ({ file, mutated }) => {
    expect.hasAssertions();
    expect(isMutated(file)).toBe(mutated);
  });
});
