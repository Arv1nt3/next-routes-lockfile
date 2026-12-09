import { describe, expect, it, onTestFinished, vi } from "vitest";
import { expectOutcome, fixtureDir, runCli } from "./harness.ts";
import type { Run } from "./harness.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const APP = fixtureDir("app-router");
const LOCKFILE = path.join(APP, "next-routes.lock");
const UPDATE = ["update", "--dir", "fixtures/app-router"];

const WROTE = {
  code: 0,
  stdout:
    "✓ Wrote fixtures/app-router/next-routes.lock (17 routes). Commit it.\n",
};

// Reads the committed lockfile and puts it back when the test ends, so a
// failing test leaves the working tree as it found it.
const keepCommittedLockfile = async (): Promise<string> => {
  const committed = await fs.readFile(LOCKFILE, "utf8");
  onTestFinished(async () => {
    await fs.writeFile(LOCKFILE, committed);
  });
  return committed;
};

// Runs update with no lockfile in place, so that the run cannot pass by
// leaving the committed one as it is.
const updateFromNothing = async (): Promise<Run> => {
  await fs.rm(LOCKFILE);
  return runCli(UPDATE);
};

describe("update", () => {
  it("writes the same lockfile from a clean build folder and from the one a build left", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    await fs.rm(path.join(APP, ".next"), { force: true, recursive: true });
    const clean = await updateFromNothing();

    expectOutcome(clean, WROTE);

    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(committed);

    const again = await updateFromNothing();

    expectOutcome(again, WROTE);

    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(committed);
  });

  it("rewrites a lockfile that no longer matches and says what changed", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    const stale = committed
      .replace("/news isr revalidate=300\n", "/news static\n")
      .replace("/sitemap.xml isr revalidate=3600\n", "");
    await fs.writeFile(LOCKFILE, stale);
    const run = await runCli(UPDATE);

    expectOutcome(run, {
      code: 0,
      stdout: [
        "✓ Updated fixtures/app-router/next-routes.lock with 2 changes. Commit it.",
        "",
        "  ~ changed  /news         static -> isr revalidate=300",
        "  + added    /sitemap.xml  isr revalidate=3600",
        "",
      ].join("\n"),
    });

    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(committed);
  });
});

// The lockfile with the number of paths of /blog/[slug] left open.
const withOpenPaths = (lockfile: string): string =>
  lockfile.replace(
    "/blog/[slug] static paths=2\n",
    "/blog/[slug] static paths=*\n",
  );

describe("update of a lockfile that leaves a path count open", () => {
  it("accepts the paths of the build and keeps the star", async () => {
    expect.hasAssertions();

    const open = withOpenPaths(await keepCommittedLockfile());
    await fs.writeFile(LOCKFILE, open);
    const run = await runCli(UPDATE);

    expectOutcome(run, {
      code: 0,
      stdout:
        "✓ fixtures/app-router/next-routes.lock is already up to date (17 routes).\n",
    });

    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(open);
  });

  it("keeps the star when it writes the lockfile again", async () => {
    expect.hasAssertions();

    const open = withOpenPaths(await keepCommittedLockfile());
    // Another line that differs, so that the run has to write the file.
    await fs.writeFile(
      LOCKFILE,
      open.replace("/news isr revalidate=300\n", "/news static\n"),
    );
    const run = await runCli(UPDATE);

    expectOutcome(run, {
      code: 0,
      stdout: [
        "✓ Updated fixtures/app-router/next-routes.lock with 1 change. Commit it.",
        "",
        "  ~ changed  /news  static -> isr revalidate=300",
        "",
      ].join("\n"),
    });

    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(open);
  });
});
