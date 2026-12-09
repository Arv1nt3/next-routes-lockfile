import { ADVISORY_URL, ISSUES_URL, LIMITATIONS_URL } from "../shared/links.js";
import type { BuildExit, RunBuild } from "./run-build.js";
import { PROJECT_DIR, record } from "./recorded-build.fixtures.js";
import {
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  otherBuildsFileOf,
  partialBuildFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { buildThatRecords } from "./project.fixtures.js";
import fs from "node:fs/promises";
import path from "node:path";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

// What to do about any build that failed, Next.js being one cause of it.
const FIX_IT = `The first error that the build printed says why, if it printed one. Fix the build and run this again. If the command passes when you run it yourself and fails again here, Next.js may be unable to build this app with an adapter attached, as happens with some apps: ${LIMITATIONS_URL}`;
const EXIT_CODE = 7;
const EXITED = `This command exited with code 7:\n\n    next build\n\n${FIX_IT}`;

// A build that ends the way `exit` says, as one that prints nothing may.
const buildThatEnds =
  (exit: BuildExit): RunBuild =>
  async () => {
    await Promise.resolve();
    return exit;
  };

const failingBuild = buildThatEnds(EXIT_CODE);

// A build whose adapter wrote that it was started with `option`.
const partOfTheApp =
  (option: string): RunBuild =>
  async (_command, environment) => {
    const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
    await fs.writeFile(partialBuildFileOf(snapshotFile), option);
    return 0;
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
        detail: `${EXITED}\n\nNext.js before 16.3.0 has a failure of its own here.`,
        headline: "The build failed, so its routes could not be recorded.",
      },
      ok: false,
    });
  });
});

describe("recordBuild failures", () => {
  it("reports a build that failed, with the code it exited with", async () => {
    expect.hasAssertions();

    const { attempt } = await record(failingBuild);

    expect(attempt).toStrictEqual({
      failure: {
        detail: EXITED,
        headline: "The build failed, so its routes could not be recorded.",
      },
      ok: false,
    });
  });

  it("names the signal that stopped a build", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatEnds("SIGKILL"));

    expect(attempt).toMatchObject({
      failure: {
        detail: `This command was stopped by the signal SIGKILL:\n\n    next build\n\n${FIX_IT}`,
      },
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
});

describe("recordBuild without routes", () => {
  it("refuses a static export, which has no routes to lock", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async (_command, environment) => {
      const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
      await fs.writeFile(staticExportFileOf(snapshotFile), "");
      return 0;
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail: `Its next.config sets \`output: "export"\`. Every route of a static export\nis static, and Next.js already fails the build when one cannot be, so no\nroute can change how it renders and there is nothing to lock. Leave this app\nout of the check.`,
        headline: "This app is a static export, which has no routes to lock.",
      },
      ok: false,
    });
  });

  it("takes a build without routes for an app that has none left", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords(serializeLockfile([])));

    expect(attempt).toStrictEqual({ ok: true, value: { routes: [] } });
  });
});

describe("recordBuild for a build of part of the app", () => {
  it.each([
    ["--debug-build-paths", "the other routes would read as removed"],
    ["--experimental-app-only", "the Pages Router would read as removed"],
    ["--experimental-build-mode compile", "--experimental-build-mode generate"],
  ])("refuses a build started with %s", async (option, said) => {
    expect.hasAssertions();

    const { attempt } = await record(partOfTheApp(option));

    expect(attempt).toMatchObject({
      failure: {
        headline:
          "The build covered only part of the app, so its routes were not recorded.",
      },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain(said);
  });

  it("says to leave out an option that it knows nothing more about", async () => {
    expect.hasAssertions();

    const { attempt } = await record(partOfTheApp("--a-later-option"));

    expect(attempt).toMatchObject({
      failure: {
        detail:
          "Next.js was started with `--a-later-option`. Leave the option out of the build command.",
      },
    });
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
      return 0;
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
      return 0;
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail: `This is a bug. Please report it at ${ISSUES_URL} with the details of the error below, after you take out what is private, such as paths and settings of your app. Report a problem that touches security at ${ADVISORY_URL} instead, where only the maintainers read it. The details of the error:`,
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
