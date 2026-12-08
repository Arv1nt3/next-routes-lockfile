import { describe, expect, it, vi } from "vitest";
import { runnerOf } from "./package-manager.js";

vi.setConfig({ testTimeout: 1000 });

interface Case {
  readonly agent: string;
  readonly runner: string;
}

describe(runnerOf, () => {
  it.each<Case>([
    { agent: "npm/12.2.3 node/v26.13.1 win32 x64", runner: "npx" },
    { agent: "pnpm/9.12.0 npm/? node/v22.11.0 linux x64", runner: "pnpm exec" },
    { agent: "yarn/4.5.0 npm/? node/v22.11.0 linux x64", runner: "yarn" },
    { agent: "bun/1.2.0 npm/? node/v22.11.0 linux x64", runner: "bunx" },
    { agent: "constructor/1.0.0", runner: "npx" },
  ])("is `$runner` for $agent", ({ agent, runner }) => {
    expect.hasAssertions();

    expect(runnerOf({ npm_config_user_agent: agent })).toBe(runner);
  });

  it("is `npx` when no package manager started the command", () => {
    expect.hasAssertions();

    expect(runnerOf({})).toBe("npx");
  });
});
