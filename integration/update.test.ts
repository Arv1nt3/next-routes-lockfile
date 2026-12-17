import { describe, expect, it, vi } from "vitest";
import { expectOutcome, runCli } from "./harness.ts";
import type { App } from "./fixture.ts";
import type { Run } from "./harness.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const UPDATE = ["update", "--dir", "fixtures/app-router"];

const WROTE = {
  code: 0,
  stdout:
    "✓ Wrote fixtures/app-router/next-routes.lock (17 routes). Commit it.\n",
};

// Runs update with no lockfile in place, so that the run cannot pass by
// leaving the committed one as it is.
const updateFromNothing = async ({ cwd, lockfile }: App): Promise<Run> => {
  await fs.rm(lockfile);
  return runCli(UPDATE, { cwd });
};

describe("update", () => {
  it("writes the same lockfile from a clean build folder and from the one a build left", async () => {
    expect.hasAssertions();

    const app = await copyFixture("app-router");
    const committed = await fs.readFile(app.lockfile, "utf8");

    await expect(fs.stat(path.join(app.dir, ".next"))).rejects.toMatchObject({
      code: "ENOENT",
    });

    const clean = await updateFromNothing(app);

    expectOutcome(clean, WROTE);

    await expect(fs.readFile(app.lockfile, "utf8")).resolves.toBe(committed);

    const again = await updateFromNothing(app);

    expectOutcome(again, WROTE);

    await expect(fs.readFile(app.lockfile, "utf8")).resolves.toBe(committed);
  });

  it("rewrites a lockfile that no longer matches and says what changed", async () => {
    expect.hasAssertions();

    const { cwd, lockfile } = await copyFixture("app-router");
    const committed = await fs.readFile(lockfile, "utf8");
    const stale = committed
      .replace("/news isr revalidate=300\n", "/news static\n")
      .replace("/sitemap.xml isr revalidate=3600\n", "");
    await fs.writeFile(lockfile, stale);
    const run = await runCli(UPDATE, { cwd });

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

    await expect(fs.readFile(lockfile, "utf8")).resolves.toBe(committed);
  });
});

// The lockfile with the number of paths of /blog/[slug] left open.
const withOpenPaths = (lockfile: string): string => {
  const open = lockfile.replace(
    "/blog/[slug] static paths=2\n",
    "/blog/[slug] static paths=*\n",
  );

  expect(open).toContain("/blog/[slug] static paths=*\n");

  return open;
};

describe("update of a lockfile that leaves a path count open", () => {
  it("accepts the paths of the build and keeps the star", async () => {
    expect.hasAssertions();

    const { cwd, lockfile } = await copyFixture("app-router");
    const open = withOpenPaths(await fs.readFile(lockfile, "utf8"));
    await fs.writeFile(lockfile, open);
    const run = await runCli(UPDATE, { cwd });

    expectOutcome(run, {
      code: 0,
      stdout:
        "✓ fixtures/app-router/next-routes.lock is already up to date (17 routes).\n",
    });

    await expect(fs.readFile(lockfile, "utf8")).resolves.toBe(open);
  });

  it("keeps the star when it writes the lockfile again", async () => {
    expect.hasAssertions();

    const { cwd, lockfile } = await copyFixture("app-router");
    const open = withOpenPaths(await fs.readFile(lockfile, "utf8"));
    // Another line that differs, so that the run has to write the file.
    await fs.writeFile(
      lockfile,
      open.replace("/news isr revalidate=300\n", "/news static\n"),
    );
    const run = await runCli(UPDATE, { cwd });

    expectOutcome(run, {
      code: 0,
      stdout: [
        "✓ Updated fixtures/app-router/next-routes.lock with 1 change. Commit it.",
        "",
        "  ~ changed  /news  static -> isr revalidate=300",
        "",
      ].join("\n"),
    });

    await expect(fs.readFile(lockfile, "utf8")).resolves.toBe(open);
  });
});
