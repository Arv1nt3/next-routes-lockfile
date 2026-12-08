import { describe, expect, it, vi } from "vitest";
import { callGitHub } from "./github-api.js";
import { startLocalGitHub } from "./github-server.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const OK = 200;
const CREATED = 201;
const BAD_GATEWAY = 502;
const TOKEN = "token-of-the-job";

describe(callGitHub, () => {
  it("reads with the token and gives the JSON of the answer", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const request = github.answerNext(OK, '[{"id":1}]');
    const answer = await callGitHub({
      method: "GET",
      token: TOKEN,
      url: `${github.url}/repos/acme/shop/issues/7/comments`,
    });

    const received = await request;

    expect(answer).toStrictEqual({ body: [{ id: 1 }], status: OK });
    expect(received).toMatchObject({
      body: "",
      headers: {
        accept: "application/vnd.github+json",
        authorization: "Bearer token-of-the-job",
        "user-agent": "next-routes-lockfile",
        "x-github-api-version": "2022-11-28",
      },
      method: "GET",
      path: "/repos/acme/shop/issues/7/comments",
    });
    // A request that sends nothing does not say what it sends.
    expect(received.headers).not.toHaveProperty("content-type");
  });

  it("writes by sending JSON", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const request = github.answerNext(CREATED, "{}");
    const answer = await callGitHub({
      json: { body: "The routes changed." },
      method: "POST",
      token: TOKEN,
      url: `${github.url}/comments`,
    });

    expect(answer).toStrictEqual({ body: {}, status: CREATED });
    await expect(request).resolves.toMatchObject({
      body: '{"body":"The routes changed."}',
      headers: {
        accept: "application/vnd.github+json",
        authorization: "Bearer token-of-the-job",
        "content-type": "application/json",
      },
      method: "POST",
    });
  });
});

describe("callGitHub with an answer that is not JSON", () => {
  it("gives the status and no body", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const request = github.answerNext(BAD_GATEWAY, "<html>Bad gateway</html>");
    const answer = await callGitHub({
      method: "GET",
      token: TOKEN,
      url: github.url,
    });

    expect(answer).toStrictEqual({ body: undefined, status: BAD_GATEWAY });
    await expect(request).resolves.toMatchObject({ method: "GET" });
  });
});
