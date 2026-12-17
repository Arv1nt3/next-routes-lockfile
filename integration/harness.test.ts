import { describe, expect, it, onTestFinished, vi } from "vitest";
import process from "node:process";
import { runNode } from "./harness.ts";

vi.setConfig({ testTimeout: 5000 });

const TERMINATION = process.platform === "win32" ? "null" : "SIGTERM";
const HOST = [
  "FIXTURE_CONFIG",
  "GITHUB_TOKEN",
  "GITHUB_SHA",
  "GITHUB_REF",
  "NEXT_ROUTES_LOCKFILE_TOKEN",
  "NEXT_ROUTES_LOCKFILE_SNAPSHOT",
  "NEXT_ROUTES_LOCKFILE_BINDINGS",
  "NEXT_ROUTES_LOCKFILE_ACTION",
  "npm_config_user_agent",
  "NPM_CONFIG_USER_AGENT",
];
const LIST = `JSON.stringify(Object.keys(process.env).filter(key => ${JSON.stringify(HOST)}.includes(key)))`;

describe(runNode, () => {
  it("starts from neutral defaults even with a configured host", async () => {
    expect.hasAssertions();

    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    for (const key of HOST) {
      vi.stubEnv(key, "host-value");
    }
    const clean = await runNode(["--print", LIST]);
    const configured = await runNode(["--print", LIST], {
      environment: { FIXTURE_CONFIG: "object" },
    });

    expect(clean.stdout.trim()).toBe("[]");
    expect(configured.stdout.trim()).toBe('["FIXTURE_CONFIG"]');
  });

  it("retains stderr and the cause of termination", async () => {
    expect.hasAssertions();

    const run = await runNode([
      "--eval",
      'process.stderr.write("stop", () => process.kill(process.pid, "SIGTERM"))',
    ]);

    expect(run.stderr).toBe("stop");
    expect(run.code).not.toBe(0);
    expect(String(run.signal)).toBe(TERMINATION);
  });
});
