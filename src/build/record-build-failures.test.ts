import { ISSUES_URL, LIMITATIONS_URL } from "../shared/links.js";
import { PROJECT_DIR, record } from "./recorded-build.fixtures.js";
import {
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  otherBuildsFileOf,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import type { RunBuild } from "./run-build.js";
import { buildThatRecords } from "./project.fixtures.js";
import fs from "node:fs/promises";
import path from "node:path";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

// What to do about any build that failed, Next.js being one cause of it.
const FIX_IT = `This command failed:\n\n    next build\n\nThe first error that the build printed says why. Fix the build and run this again. If the command passes when you run it yourself and fails again here, Next.js may be unable to build this app with an adapter attached, as happens with some apps: ${LIMITATIONS_URL}`;

// A build that ends with an error of its own.
const failingBuild: RunBuild = async () => {
  await Promise.resolve();
  return false;
};

describe("recordBuild for a build that fails", () => {
  it("adds the failure that the Next.js of the app is known for", async () => {
    expect.hasAssertions();

    const { attempt } = await record(
      failingBuild,
      {},
      "Next.js before 16.3.0 has a failure of its own here.",
    );

    expect(attempt).toStrictEqual({
      failure: {
        detail: `${FIX_IT}\n\nNext.js before 16.3.0 has a failure of its own here.`,
        headline: "The build failed, so its routes could not be recorded.",
      },
      ok: false,
    });
  });
});

describe("recordBuild failures", () => {
  it("reports a build that failed", async () => {
    expect.hasAssertions();

    const { attempt } = await record(failingBuild);

    expect(attempt).toStrictEqual({
      failure: {
        detail: FIX_IT,
        headline: "The build failed, so its routes could not be recorded.",
      },
      ok: false,
    });
  });

  it("says why a build command could not be started", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async () => {
      await Promise.resolve();
      throw new Error("spawn /bin/sh ENOENT");
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail:
          "Starting this command:\n\n    next build\n\nfailed with this error:\n\n    spawn /bin/sh ENOENT\n\nCheck that its program, and the shell that runs a command line, can be started from here, then run this again.",
        headline: "The build command could not be started.",
      },
      ok: false,
    });
  });

  it("explains a build that did not report", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords());

    expect(attempt).toMatchObject({
      failure: { headline: "The build finished without reporting its routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain("withRoutesLockfile");
  });

  it("refuses a build without routes, as a static export has none to lock", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords(serializeLockfile([])));

    expect(attempt).toMatchObject({
      failure: { headline: "The build reported no routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain("is not a static export");
    expect(JSON.stringify(attempt)).toContain(ISSUES_URL);
  });
});

describe("recordBuild for a build of other apps", () => {
  it("names the app that the build command built in place of this one", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async (_command, environment) => {
      const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
      await fs.writeFile(
        otherBuildsFileOf(snapshotFile),
        `${JSON.stringify(path.join(PROJECT_DIR, "docs"))}\n`,
      );
      return true;
    });

    expect(attempt).toMatchObject({
      failure: { headline: "The build finished without reporting its routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain(
      String.raw`looked for the app in the current folder, and the build command built:\n\n    docs\n\n`,
    );
  });
});

describe("recordBuild defects", () => {
  it("asks for a report when the adapter could not record the routes", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async (_command, environment) => {
      const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
      await fs.writeFile(
        failureFileOf(snapshotFile),
        "TypeError: boom\n\n    at record\n",
      );
      return true;
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail: `This is a bug. Please report it at ${ISSUES_URL} with the details of the error:`,
        evidence: "    TypeError: boom\n\n        at record",
        headline:
          "next-routes-lockfile could not record the routes of this build.",
      },
      ok: false,
    });
  });

  it("asks for a report when the recorded routes cannot be read", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords("garbage\n"));

    expect(attempt).toMatchObject({
      failure: {
        headline:
          "next-routes-lockfile could not record the routes of this build.",
      },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain(
      "line 1: expected the first line to be",
    );
  });
});
