import { buildThatRecords, makeProject } from "../build/project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PRICING } from "../report/report.fixtures.js";
import type { RunRequest } from "./args.js";
import { examine } from "./examine.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordSystem } from "./system.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";
import { targetOf } from "./target.js";

vi.setConfig({ testTimeout: 5000 });

const BUILT_TEXT = serializeLockfile([PRICING]);
const CHECK: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};
const UPDATE: RunRequest = { ...CHECK, command: "update" };

describe(examine, () => {
  it("finds no lockfile to compare the routes of the build with for check", async () => {
    expect.hasAssertions();

    const { builds, system } = recordSystem(
      await makeProject(),
      buildThatRecords(BUILT_TEXT),
    );
    const target = targetOf(CHECK, system);

    await expect(examine(CHECK, target, system)).resolves.toMatchObject({
      headline: "next-routes.lock does not exist yet.",
      status: "missing",
    });
    expect(builds).toMatchObject([{ command: { text: "next build" } }]);
  });

  it("writes the routes of the build to the lockfile for update", async () => {
    expect.hasAssertions();

    const { system } = recordSystem(
      await makeProject(),
      buildThatRecords(BUILT_TEXT),
    );
    const target = targetOf(UPDATE, system);

    await expect(examine(UPDATE, target, system)).resolves.toMatchObject({
      headline: "Wrote next-routes.lock (1 route). Commit it.",
      status: "ok",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(BUILT_TEXT);
  });

  it("builds with the build command of the request, where it was run", async () => {
    expect.hasAssertions();

    const { builds, system } = recordSystem(
      await makeProject(),
      buildThatRecords(BUILT_TEXT),
    );
    const request = { ...UPDATE, build: ["npm", "run", "build"] };
    await examine(request, targetOf(request, system), system);

    expect(builds).toMatchObject([
      {
        command: {
          arguments: ["run", "build"],
          cwd: system.cwd,
          file: "npm",
          shell: false,
        },
      },
    ]);
  });
});

describe("examine of an app whose routes it cannot get", () => {
  it("reports an app it cannot build without building it", async () => {
    expect.hasAssertions();

    const { builds, system } = recordSystem(
      path.join(await makeProject(), "missing"),
      buildThatRecords(BUILT_TEXT),
    );
    const report = await examine(CHECK, targetOf(CHECK, system), system);

    expect(report).toMatchObject({
      headline: `${system.cwd} is not a folder.`,
      status: "error",
    });
    expect(builds).toHaveLength(0);
  });

  it("reports a build that did not report its routes", async () => {
    expect.hasAssertions();

    const { system } = recordSystem(await makeProject(), buildThatRecords());
    const report = await examine(UPDATE, targetOf(UPDATE, system), system);

    expect(report).toMatchObject({
      headline: "The build finished without reporting its routes.",
      status: "error",
    });
    await expect(
      fs.stat(path.join(system.cwd, "next-routes.lock")),
    ).rejects.toThrow("ENOENT");
  });
});
