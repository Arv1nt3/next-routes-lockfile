import { describe, expect, it, onTestFinished, vi } from "vitest";
import { fixtureDir, runCli } from "./harness.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const APP = fixtureDir("app-router");
const LOCKFILE = path.join(APP, "next-routes.lock");
const UPDATE = ["update", "--dir", "fixtures/app-router"];

// Reads the committed lockfile and puts it back when the test ends, so a
// failing test leaves the working tree as it found it.
const keepCommittedLockfile = async (): Promise<string> => {
  const committed = await fs.readFile(LOCKFILE, "utf8");
  onTestFinished(async () => {
    await fs.writeFile(LOCKFILE, committed);
  });
  return committed;
};

describe("update", () => {
  it("writes the same bytes from a fresh build and from a cached one", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    await fs.rm(path.join(APP, ".next"), { force: true, recursive: true });
    const fresh = await runCli(UPDATE);
    const afterFresh = await fs.readFile(LOCKFILE, "utf8");
    const cached = await runCli(UPDATE);
    const afterCached = await fs.readFile(LOCKFILE, "utf8");

    expect(afterFresh).toBe(committed);
    expect(afterCached).toBe(committed);
    expect([fresh.stdout, cached.stdout]).toStrictEqual([
      "✓ fixtures/app-router/next-routes.lock is already up to date (14 routes).\n",
      "✓ fixtures/app-router/next-routes.lock is already up to date (14 routes).\n",
    ]);
  });

  it("rewrites a lockfile that no longer matches and says what changed", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    const stale = committed
      .replace("/news isr revalidate=300\n", "/news static\n")
      .replace("/sitemap.xml isr revalidate=3600\n", "");
    await fs.writeFile(LOCKFILE, stale);
    const run = await runCli(UPDATE);

    expect(run.stdout).toBe(
      [
        "✓ Updated fixtures/app-router/next-routes.lock with 2 changes. Commit it.",
        "",
        "  ~ changed  /news         static -> isr revalidate=300",
        "  + added    /sitemap.xml  isr revalidate=3600",
        "",
      ].join("\n"),
    );
    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(committed);
  });

  it("creates the lockfile of an app that has none", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    await fs.rm(LOCKFILE);
    const run = await runCli(UPDATE);

    expect(run.stdout).toBe(
      "✓ Wrote fixtures/app-router/next-routes.lock (14 routes). Commit it.\n",
    );
    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(committed);
  });
});

describe("update of a lockfile that leaves a path count open", () => {
  it("accepts the paths of the build and keeps the star", async () => {
    expect.hasAssertions();

    const committed = await keepCommittedLockfile();
    const open = committed.replace(
      "/blog/[slug] static paths=2\n",
      "/blog/[slug] static paths=*\n",
    );
    await fs.writeFile(LOCKFILE, open);
    const run = await runCli(UPDATE);

    expect(run.stdout).toBe(
      "✓ fixtures/app-router/next-routes.lock is already up to date (14 routes).\n",
    );
    await expect(fs.readFile(LOCKFILE, "utf8")).resolves.toBe(open);
  });
});
