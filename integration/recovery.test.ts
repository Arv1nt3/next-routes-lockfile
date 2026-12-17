import { describe, expect, it, vi } from "vitest";
import { expectRun, readReport, runCli } from "./harness.ts";
import type { App } from "./fixture.ts";
import type { Run } from "./harness.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 300_000 });

const HEADER = "# next-routes-lockfile format 1";
const CURRENT = "/blog/[slug] static paths=2";
const OPEN = "/blog/[slug] static paths=*";
const EXIT_DIFFERENT = 1;
const EXIT_UNSURE = 2;
const UPDATE = ["update", "--dir", "fixtures/app-router", "--json"];
const CHECK = ["check", "--dir", "fixtures/app-router", "--json"];
const LOCKFILE = "fixtures/app-router/next-routes.lock";

const expectJson = (
  run: Run,
  fields: Readonly<Record<string, unknown>>,
): void => {
  expect(run.stderr).toContain("▲ Next.js");
  expect(readReport(run)).toMatchObject({
    ...fields,
    lockfile: LOCKFILE,
    version: 1,
  });
};

describe("check --json without a lockfile", () => {
  it("reports the missing baseline on stdout and leaves the lockfile absent", async () => {
    expect.hasAssertions();

    const app = await copyFixture("app-router");
    await fs.unlink(app.lockfile);
    const missing = await runCli(CHECK, app);

    expectRun(missing, { code: missing.code }, { code: EXIT_DIFFERENT });
    expectJson(missing, {
      accept: "npx next-routes-lockfile update --dir fixtures/app-router",
      added: [],
      changed: [],
      command: "check",
      message: `${LOCKFILE} does not exist yet.`,
      removed: [],
      status: "missing",
    });

    await expect(fs.lstat(app.lockfile)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

// Git reused two rows from the older unresolved conflict. Only a
// fragment of the older base remains between the new markers.
const TAIL = [
  "||||||| prior-base.lock",
  "/a/[id] static paths=5",
  "/blog/[slug] static paths=5",
  "=======",
  "/a/[id] static paths=7",
  OPEN,
  ">>>>>>> prior-theirs.lock",
  "=======",
  "/blog/[slug] static paths=3",
  ">>>>>>> current-theirs.lock",
];
const FIRST = [
  "<<<<<<< current-ours.lock",
  "/a/[id] static paths=1",
  "||||||| current-base.lock",
  "<<<<<<< prior-ours.lock",
  "/a/[id] static paths=4",
  "=======",
  "/a/[id] static paths=3",
  ">>>>>>> current-theirs.lock",
];
const NUMERIC = "/blog/[slug] static paths=1";

const fragment = (open: boolean): string =>
  [
    HEADER,
    ...(open ? FIRST : []),
    "/a/[id] static paths=4",
    "<<<<<<< current-ours.lock",
    open ? OPEN : NUMERIC,
    "||||||| current-base.lock",
    "/blog/[slug] static paths=4",
    ...TAIL.map((line) => (open && line === OPEN ? NUMERIC : line)),
    "",
  ].join("\n");

const refuseFragment = async (app: App, open: boolean): Promise<void> => {
  const damaged = fragment(open);
  await fs.writeFile(app.lockfile, damaged);
  const refused = await runCli(UPDATE, app);

  expectRun(refused, { code: refused.code }, { code: EXIT_UNSURE });

  expectJson(refused, { command: "update", status: "error" });

  await expect(fs.readFile(app.lockfile, "utf8")).resolves.toBe(damaged);
};

const addPost = async (dir: string): Promise<void> => {
  const page = path.join(dir, "app", "blog", "[slug]", "page.jsx");
  const original = await fs.readFile(page, "utf8");
  const changed = original.replace(
    '{ slug: "second-post" }',
    '{ slug: "second-post" }, { slug: "third-post" }',
  );

  expect(changed).not.toBe(original);

  await fs.writeFile(page, changed);
};

const repaired = (lock: string, open: boolean): string =>
  open ? lock.replace(CURRENT, OPEN) : lock;

const repair = async (app: App, open: boolean): Promise<void> => {
  const lock = await fs.readFile(app.lockfile, "utf8");
  await refuseFragment(app, open);
  await fs.writeFile(
    app.lockfile,
    [HEADER, open ? OPEN : NUMERIC, ""].join("\n"),
  );
  const updated = await runCli(UPDATE, app);

  expectRun(updated, { code: updated.code }, { code: 0 });
  expectJson(updated, { command: "update", status: "ok" });

  await expect(fs.readFile(app.lockfile, "utf8")).resolves.toBe(
    repaired(lock, open),
  );
};

describe("update after a merge with fragments of an earlier conflict", () => {
  it.each([
    { code: EXIT_DIFFERENT, open: false, status: "drift" },
    { code: 0, open: true, status: "ok" },
  ] as const)(
    "leaves the choice to the author and respects open=$open on the next build",
    async ({ code, open, status }) => {
      expect.hasAssertions();

      const app = await copyFixture("app-router");
      await repair(app, open);
      await addPost(app.dir);
      const checked = await runCli(CHECK, app);

      expectRun(checked, { code: checked.code }, { code });

      expectJson(checked, { command: "check", status });
    },
  );
});
