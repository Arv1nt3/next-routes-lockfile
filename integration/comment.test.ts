import type {
  LocalGitHub,
  Received,
} from "../src/report/github-server.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import {
  startLocalGitHub,
  writtenComment,
} from "../src/report/github-server.fixtures.ts";
import type { Run } from "./harness.ts";
import { runCli } from "./harness.ts";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_DIFFERENT = 1;
const OK = 200;
const CREATED = 201;
const COMMENT_ID = 1;
const MARKER = "<!-- next-routes-lockfile fixtures/drift/next-routes.lock -->";

interface Exchange {
  readonly finished: Run;
  readonly listed: Received;
  readonly written: Received;
}

// Runs `check --comment` on the drift fixture in a job of a pull request,
// and answers its requests as GitHub does: no comment yet, then the comment
// it wrote, which starts with the mark.
const commentThrough = async (github: LocalGitHub): Promise<Exchange> => {
  const run = runCli(["check", "--dir", "fixtures/drift", "--comment"], {
    environment: {
      GITHUB_API_URL: github.url,
      GITHUB_REF: "refs/pull/7/merge",
      GITHUB_REPOSITORY: "acme/shop",
      NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
    },
  });
  // Fails once the command ends: one that ends before it sends the request
  // awaited would otherwise leave the test waiting until it times out.
  const ending = async (request: string): Promise<never> => {
    const ended = await run;
    throw new Error(
      `The command ended with exit code ${String(ended.code)} before it ${request}:\n${ended.stderr}`,
    );
  };
  const listed = await Promise.race([
    github.answerNext(OK, "[]"),
    ending("asked GitHub for the comments of the pull request"),
  ]);
  const written = await Promise.race([
    github.answerNext(CREATED, writtenComment(COMMENT_ID)),
    ending("asked GitHub to write its comment"),
  ]);
  return { finished: await run, listed, written };
};

describe("check --comment in a job of a pull request", () => {
  it("looks for its earlier comment, then writes the report as a new one", async () => {
    expect.hasAssertions();

    const { finished, listed, written } = await commentThrough(
      await startLocalGitHub(),
    );

    expect(listed).toMatchObject({
      headers: { authorization: "Bearer token-of-the-job" },
      method: "GET",
      path: "/repos/acme/shop/issues/7/comments?per_page=100&page=1",
    });
    expect(written).toMatchObject({
      method: "POST",
      path: "/repos/acme/shop/issues/7/comments",
    });
    expect(written.body).toContain(
      String.raw`${MARKER}\n### next-routes-lockfile: <code>fixtures/drift/next-routes&#46;lock</code>`,
    );
    expect(finished.stderr).not.toContain("Could not comment");
    expect(finished.code).toBe(EXIT_DIFFERENT);
  });
});
