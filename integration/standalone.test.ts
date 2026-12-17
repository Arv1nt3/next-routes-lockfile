import { describe, expect, it, vi } from "vitest";
import { saidBy } from "./standalone.ts";

vi.setConfig({ testTimeout: 1000 });

const EXIT_UNSURE = 2;
const HINT = "Next.js 16.3.0 to 16.3.4 have a failure of their own here.";
const FAILURE = { code: EXIT_UNSURE, signal: undefined, stdout: "" };

describe("a failed standalone build", () => {
  it.each([
    "/developer's work/apps/web/.next/next-server.js.nft.json",
    String.raw`C:\developer's work\apps\web\.next\next-server.js.nft.json`,
  ])("recognises the actual missing trace at %s", (file) => {
    expect.hasAssertions();

    const stderr = `Error: ENOENT: no such file or directory, open '${file}'\n${HINT}`;

    expect(saidBy({ ...FAILURE, stderr })).toMatchObject({
      failedOnItsOwn: true,
      namedFailure: true,
    });
  });

  it("does not mistake CLI advice for the failure of Next.js", () => {
    expect.hasAssertions();

    const stderr = `▲ Next.js 16.3.0\nModule not found\n${HINT} next-server.js.nft.json`;

    expect(saidBy({ ...FAILURE, stderr })).toMatchObject({
      failedOnItsOwn: false,
      namedFailure: true,
    });
  });
});
