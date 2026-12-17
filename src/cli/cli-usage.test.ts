import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Failure } from "../report/report.js";
import type { RecordedSystem } from "./system.fixtures.js";
import { USAGE } from "./args.js";
import { recordSystem } from "./system.fixtures.js";
import { run } from "./cli.js";

vi.setConfig({ testTimeout: 5000 });

const EXIT_ERROR = 2;
// Why the folder of a run is not known, as the system would say it.
const NO_FOLDER: Failure = {
  detail:
    "It was deleted or moved after the shell went into it. Go to the folder of the app with `cd`, then run this again.",
  headline: "The current folder no longer exists.",
};

// An app whose build would record nothing: these command lines build nothing.
const appWith = async (): Promise<RecordedSystem> =>
  recordSystem(await makeProject(), buildThatRecords());

describe("run without a build", () => {
  it("prints how the command is used", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["--help"], app.system)).resolves.toBe(0);
    expect(app.output()).toBe(USAGE);
    expect(app.builds).toHaveLength(0);
  });

  it("prints the version", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["--version"], app.system)).resolves.toBe(0);
    expect(app.output()).toMatch(/^\d+\.\d+\.\d+\n$/u);
  });

  it("explains a command line it cannot read and points at the help", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["build"], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toBe(
      "✗ Unknown command `build`. Expected `check` or `update`.\nRun `npx next-routes-lockfile --help` to see how it is used.\n",
    );
    expect(app.output()).toBe("");
  });

  it("points at the help with the package manager that started it", async () => {
    expect.hasAssertions();

    const app = recordSystem(await makeProject(), buildThatRecords(), {
      npm_config_user_agent: "yarn/4.5.0 npm/? node/v22.12.0 linux x64",
    });

    await expect(run(["check", "-x"], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toBe(
      "✗ Unknown option `-x`.\nRun `yarn next-routes-lockfile --help` to see how it is used.\n",
    );
  });
});

describe("run in a folder that is not known", () => {
  it("still prints the help and the version", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = { ...app.system, cwd: NO_FOLDER };

    await expect(run(["--help"], system)).resolves.toBe(0);
    await expect(run(["--version"], system)).resolves.toBe(0);
    expect(app.output()).toMatch(/^Usage: [^]+\n\d+\.\d+\.\d+\n$/u);
  });

  it("says why the folder is not known instead of building", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = { ...app.system, cwd: NO_FOLDER };

    await expect(run(["check"], system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toBe(
      "✗ The current folder no longer exists.\n\nIt was deleted or moved after the shell went into it. Go to the folder of the app with `cd`, then run this again.\n",
    );
    expect(app.output()).toBe("");
    expect(app.builds).toHaveLength(0);
  });

  it("says so as JSON, naming the lockfile as the command line gave it", async () => {
    expect.hasAssertions();

    const app = await appWith();
    const system = { ...app.system, cwd: NO_FOLDER };

    await expect(
      run(["update", "--json", "--dir", "apps/web"], system),
    ).resolves.toBe(EXIT_ERROR);

    const document: unknown = JSON.parse(app.output());

    expect(document).toMatchObject({
      command: "update",
      lockfile: "apps/web/next-routes.lock",
      message: "The current folder no longer exists.",
      status: "error",
    });
    expect(app.errors()).toBe("");
  });
});

describe("visible command-line spelling", () => {
  it("shows a hidden character instead of rejecting an apparently valid command", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check\u{200B}"], app.system)).resolves.toBe(EXIT_ERROR);
    expect(app.errors()).toContain('Unknown command `"check\\u200b"`.');
    expect(app.output()).toBe("");
    expect(app.builds).toHaveLength(0);
  });

  it("keeps a line break in an unknown option on the diagnostic line", async () => {
    expect.hasAssertions();

    const app = await appWith();

    await expect(run(["check", "--json\nextra"], app.system)).resolves.toBe(
      EXIT_ERROR,
    );
    expect(app.errors()).toContain('Unknown option `"--json\\nextra"`.');
    expect(app.output()).toBe("");
    expect(app.builds).toHaveLength(0);
  });
});
