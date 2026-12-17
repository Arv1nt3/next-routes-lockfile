import type {
  LocalGitHub,
  Received,
} from "../src/report/github-server.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import { diagnosticOf, runCli } from "./harness.ts";
import {
  startLocalGitHub,
  writtenComment,
} from "../src/report/github-server.fixtures.ts";
import type { App } from "./fixture.ts";
import type { Run } from "./harness.ts";
import { copyFixture } from "./fixture.ts";
import fs from "node:fs/promises";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_DIFFERENT = 1;
const OK = 200;
const CREATED = 201;
const COMMENT_ID = 1;
const THREAD_ID = 379;
const NEXT_BIN = "../../node_modules/next/dist/bin/next";
const TOKEN = "token-of-the-job";
const MARKER = "<!-- next-routes-lockfile fixtures/drift/next-routes.lock -->";

interface Exchange {
  readonly finished: Run;
  readonly stored: string;
  readonly written: Pick<Received, "body" | "method" | "path">;
}

interface Thread {
  readonly build?: readonly string[];
  readonly id: number;
  readonly previous?: string;
}

const SHA = "9631028963102896310289631028963102896310";
const COMMENT = {
  body: `${MARKER}\nPrevious result`,
  id: COMMENT_ID,
  user: { login: "github-actions[bot]", type: "Bot" },
};

const ending = async (
  result: Readonly<Promise<Run>>,
  request: string,
): Promise<never> => {
  const ended = await result;
  throw new Error(
    `The CLI exited before it ${request}: ${diagnosticOf(ended)}`,
  );
};

const commentThrough = async (
  github: LocalGitHub,
  cwd: string,
  { build = [], id, previous }: Thread,
): Promise<Exchange> => {
  const run = runCli(
    ["check", "--dir", "fixtures/drift", "--comment", ...build],
    {
      cwd,
      environment: {
        GITHUB_API_URL: github.url,
        GITHUB_REF: "refs/pull/7/merge",
        GITHUB_REPOSITORY: "acme/shop",
        GITHUB_SHA: SHA,
        NEXT_ROUTES_LOCKFILE_TOKEN: TOKEN,
      },
    },
  );
  const listed = await Promise.race([
    github.answerNext(OK, previous === undefined ? "[]" : `[${previous}]`),
    ending(run, "listed comments"),
  ]);
  const revision = await Promise.race([
    github.answerNext(
      OK,
      JSON.stringify({ merge_commit_sha: SHA, state: "open" }),
    ),
    ending(run, "verified the revision"),
  ]);
  const stored = writtenComment(id);
  const written = await Promise.race([
    github.answerNext(previous === undefined ? CREATED : OK, stored),
    ending(run, "wrote the comment"),
  ]);

  expect(listed).toMatchObject({
    headers: { authorization: `Bearer ${TOKEN}` },
    method: "GET",
    path: "/repos/acme/shop/issues/7/comments?per_page=100&page=1",
  });
  expect(revision).toMatchObject({
    method: "GET",
    path: "/repos/acme/shop/pulls/7",
  });

  return {
    finished: await run,
    stored: stored(written.body),
    written,
  };
};

describe("check --comment in a job of a pull request", () => {
  it("looks for its earlier comment, then writes the report as a new one", async () => {
    expect.hasAssertions();

    const { cwd } = await copyFixture("drift");
    const { finished, written } = await commentThrough(
      await startLocalGitHub(),
      cwd,
      { id: COMMENT_ID },
    );

    expect(written).toMatchObject({
      method: "POST",
      path: "/repos/acme/shop/issues/7/comments",
    });
    expect(written.body).toContain(
      String.raw`${MARKER}\n### next-routes-lockfile: <code>fixtures/drift/next-routes&#46;lock</code>`,
    );
    expect({
      code: finished.code,
      warned: finished.stderr.includes("Could not comment"),
    }).toStrictEqual({ code: EXIT_DIFFERENT, warned: false });
  });
});

const expectResolved = (body: string): void => {
  expect(body).toContain("matches this build");
  expect(body).not.toContain("Previous result");
  expect(body).not.toContain("Prompt for a coding agent");
  expect(body).not.toContain("token-of-the-job");
};

describe("check --comment after an update", () => {
  it("updates the existing comment after the drift has been resolved", async () => {
    expect.hasAssertions();

    const { cwd } = await copyFixture("drift");
    const updated = await runCli(["update", "--dir", "fixtures/drift"], {
      cwd,
    });

    expect(updated.code).toBe(0);

    const { finished, written } = await commentThrough(
      await startLocalGitHub(),
      cwd,
      { id: COMMENT_ID, previous: JSON.stringify(COMMENT) },
    );

    expect(written).toMatchObject({
      method: "PATCH",
      path: "/repos/acme/shop/issues/comments/1",
    });
    expect(written.body).toContain(MARKER);

    expectResolved(written.body);

    expect(finished.stderr).not.toContain("Could not comment");
    expect(finished.code).toBe(0);
  });
});

const expectThread = (
  { finished, written }: Exchange,
  method: "PATCH" | "POST",
  code: number,
): void => {
  expect(written).toMatchObject({
    method,
    path:
      method === "POST"
        ? "/repos/acme/shop/issues/7/comments"
        : `/repos/acme/shop/issues/comments/${String(THREAD_ID)}`,
  });
  expect(written.body).toContain(MARKER);
  expect(`${written.body}${finished.stdout}${finished.stderr}`).not.toContain(
    TOKEN,
  );
  expect(finished.stderr).toContain("▲ Next.js");
  expect({
    code: finished.code,
    warned: finished.stderr.includes("Could not comment"),
  }).toStrictEqual({ code, warned: false });
};

const PRICING =
  "| changed | <code>/pricing</code> | <code>static</code> | <code>dynamic</code> |";

// Keep the app unchanged and accept just one of the recorded differences.
const changeDrift = async ({ lockfile }: App): Promise<void> => {
  const original = await fs.readFile(lockfile, "utf8");
  const partial = original.replace("/pricing static", "/pricing dynamic");

  expect(partial).not.toBe(original);

  await fs.writeFile(lockfile, partial);
};

const expectPrivateCommand = ({ finished, written }: Exchange): void => {
  expect(finished.stdout).toContain(NEXT_BIN);
  expect(written.body).not.toContain(NEXT_BIN);
  expect(written.body).toContain(
    "Use the same custom build command as this job.",
  );
};

const expectChanged = (first: Exchange, second: Exchange): void => {
  expectThread(first, "POST", EXIT_DIFFERENT);
  expectThread(second, "PATCH", EXIT_DIFFERENT);
  expectPrivateCommand(second);

  expect(first.written.body).toContain("5 routes differ");
  expect(first.written.body).toContain(PRICING);
  expect(second.written.body).toContain("4 routes differ");
  expect(second.written.body).not.toContain(PRICING);
  expect(second.written.body).not.toBe(first.written.body);
};

const resolveThread = async (
  github: LocalGitHub,
  cwd: string,
  previous: string,
): Promise<void> => {
  const updated = await runCli(["update", "--dir", "fixtures/drift"], { cwd });

  expect(updated.code).toBe(0);

  const clean = await commentThrough(github, cwd, { id: THREAD_ID, previous });
  expectThread(clean, "PATCH", 0);
  expectResolved(clean.written.body);

  expect(clean.written.body).not.toContain("routes differ");
};

describe("successive pull request checks", () => {
  it("edits the same comment for a different drift and then a clean build", async () => {
    expect.hasAssertions();

    const app = await copyFixture("drift");
    const github = await startLocalGitHub();
    const first = await commentThrough(github, app.cwd, { id: THREAD_ID });
    await changeDrift(app);
    const second = await commentThrough(github, app.cwd, {
      build: ["--", "node", NEXT_BIN, "build", "fixtures/drift"],
      id: THREAD_ID,
      previous: first.stored,
    });

    expectChanged(first, second);

    await resolveThread(github, app.cwd, second.stored);
  });
});
