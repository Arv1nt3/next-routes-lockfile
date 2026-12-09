import { describe, expect, it, vi } from "vitest";
import { runCli } from "./harness.ts";
import { startLocalGitHub } from "../src/report/github-server.fixtures.ts";

vi.setConfig({ testTimeout: 300_000 });

const EXIT_DIFFERENT = 1;
const OK = 200;
const CREATED = 201;

describe("check --comment in a job of a pull request", () => {
  it("looks for its earlier comment, then writes the report as a new one", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const run = runCli(["check", "--dir", "fixtures/drift", "--comment"], {
      environment: {
        GITHUB_API_URL: github.url,
        GITHUB_REF: "refs/pull/7/merge",
        GITHUB_REPOSITORY: "acme/shop",
        NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
      },
    });
    const listed = await github.answerNext(OK, "[]");
    const written = await github.answerNext(CREATED, '{"id":1}');
    const finished = await run;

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
      String.raw`<!-- next-routes-lockfile fixtures/drift/next-routes.lock -->\n### next-routes-lockfile: <code>fixtures/drift/next-routes&#46;lock</code>`,
    );
    expect(finished.code).toBe(EXIT_DIFFERENT);
  });
});
