import {
  SNAPSHOT_FILE_VARIABLE,
  recordedBuildFileOf,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { ADAPTER_URL } from "../shared/links.js";
import { PRICING } from "../report/report.fixtures.js";
import type { RunBuild } from "./run-build.js";
import fs from "node:fs/promises";
import path from "node:path";
import { record } from "./recorded-build.fixtures.js";
import { recordingOf } from "./project.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const RECORDED = recordingOf([PRICING]);
const RECORDED_ID = "build-1";
const LATER_ID = "build-2";

// What a build command left: the routes of the build that the adapter
// recorded, the note beside them, and the ID of the build that its build
// directory holds at the end. The folder of the snapshot stands in for the
// build directory.
interface Left {
  readonly finalId?: string;
  readonly note?: (distDir: string) => string;
}

const noteOf = (distDir: string): string =>
  JSON.stringify({ buildId: RECORDED_ID, distDir });

const buildThatLeaves =
  (left: Left): RunBuild =>
  async (_command, environment) => {
    const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
    const distDir = path.dirname(snapshotFile);
    await fs.writeFile(snapshotFile, serializeLockfile(RECORDED.routes));
    if (left.note !== undefined) {
      await fs.writeFile(recordedBuildFileOf(snapshotFile), left.note(distDir));
    }
    if (left.finalId !== undefined) {
      await fs.writeFile(path.join(distDir, "BUILD_ID"), left.finalId);
    }
    return 0;
  };

describe("recordBuild when the build directory holds a later build", () => {
  it("refuses the routes of the earlier build and says how to go on", async () => {
    expect.hasAssertions();

    const left = { finalId: LATER_ID, note: noteOf };
    const { attempt, seen } = await record(buildThatLeaves(left));
    const distDir = path.dirname(String(seen[SNAPSHOT_FILE_VARIABLE]));

    expect(attempt).toStrictEqual({
      failure: {
        detail: `The build directory \`${distDir}\` holds a later build than the one whose routes were recorded. That later build ran without the adapter of next-routes-lockfile: its next.config may set an adapter of its own, which \`withRoutesLockfile\` wraps, or the command may have put back a build from a cache. Give this command a build command that builds the app once, or wrap that adapter: ${ADAPTER_URL}`,
        headline:
          "The build command built the app again without recording its routes, so the routes of its last build are unknown.",
      },
      ok: false,
    });
  });
});

// Builds after which the routes are those of the last build, or after which
// nothing can tell otherwise.
const KEPT: readonly (readonly [string, Left])[] = [
  [
    "the build directory holds the same ID",
    { finalId: RECORDED_ID, note: noteOf },
  ],
  ["the build directory holds no ID", { note: noteOf }],
  ["the build left no note", { finalId: LATER_ID }],
  [
    "the note has another shape",
    { finalId: LATER_ID, note: (): string => "null" },
  ],
  [
    "the note names no ID",
    {
      finalId: LATER_ID,
      note: (distDir: string): string => JSON.stringify({ distDir }),
    },
  ],
  [
    "the note names no folder",
    {
      finalId: LATER_ID,
      note: (): string => JSON.stringify({ buildId: RECORDED_ID }),
    },
  ],
];

describe("recordBuild when nothing shows a later build", () => {
  it.each(KEPT)("gives the routes when %s", async (_case, left) => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatLeaves(left));

    expect(attempt).toStrictEqual({ ok: true, value: RECORDED });
  });
});
