import {
  addressOfNothing,
  startLocalGitHub,
  writtenComment,
} from "./github-server.fixtures.js";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { callGitHub } from "./github-api.js";
import { messageOf } from "../shared/errors.js";

vi.setConfig({ testTimeout: 5000 });

const OK = 200;
const CREATED = 201;
const FORBIDDEN = 403;
const BAD_GATEWAY = 502;
const TOKEN = "token-of-the-job";
const COMMENT_ID = 7;
// How long a request may wait for its answer, and a wait that a test can afford.
const TEN_SECONDS = 10_000;
const SOON = 50;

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

    expect(answer).toMatchObject({ body: [{ id: 1 }], status: OK });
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
});

describe("callGitHub when writing", () => {
  it("writes by sending JSON", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const request = github.answerNext(CREATED, writtenComment(COMMENT_ID));
    const answer = await callGitHub({
      json: { body: "The routes changed." },
      method: "POST",
      token: TOKEN,
      url: `${github.url}/comments`,
    });

    expect(answer).toMatchObject({
      body: {
        body: "The routes changed.",
        id: COMMENT_ID,
        user: { login: "github-actions[bot]", type: "Bot" },
      },
      status: CREATED,
    });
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

describe("callGitHub with the headers of an answer", () => {
  it("gives them by their names in lower case", async () => {
    expect.hasAssertions();

    const github = await startLocalGitHub();
    const request = github.answerNext(FORBIDDEN, "{}", {
      "Retry-After": "60",
      "X-RateLimit-Remaining": "0",
    });
    const answer = await callGitHub({
      method: "GET",
      token: TOKEN,
      url: github.url,
    });

    expect(answer.headers).toMatchObject({
      "retry-after": "60",
      "x-ratelimit-remaining": "0",
    });
    await expect(request).resolves.toMatchObject({ method: "GET" });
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

    expect(answer).toMatchObject({ body: undefined, status: BAD_GATEWAY });
    await expect(request).resolves.toMatchObject({ method: "GET" });
  });
});

describe("callGitHub with a request that gets no answer", () => {
  it("is rejected with the reason in its cause when nothing listens", async () => {
    expect.hasAssertions();

    const call = callGitHub({
      method: "GET",
      token: TOKEN,
      url: await addressOfNothing(),
    });
    const failure: unknown = await call.catch((error: unknown) => error);

    expect(messageOf(failure)).toMatch(
      /^The request to GitHub got no answer: fetch failed: connect ECONNREFUSED 127\.0\.0\.1:\d+\. Check that `GITHUB_API_URL` is the address of the API of your GitHub, then run the job again\.$/u,
    );
    // What Node.js threw is kept, for whoever looks into it.
    expect(failure).toHaveProperty("cause.message", "fetch failed");
  });

  it("stops waiting for a GitHub that does not answer", async () => {
    expect.hasAssertions();

    // The server takes the request and never answers it.
    const github = await startLocalGitHub();
    const soon = AbortSignal.timeout(SOON);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(soon);
    onTestFinished(() => {
      timeout.mockRestore();
    });

    const failure: unknown = await callGitHub({
      method: "GET",
      token: TOKEN,
      url: github.url,
    }).catch((error: unknown) => error);

    expect(messageOf(failure)).toBe(
      "GitHub did not answer within 10 seconds. Run the job again; GitHub may be slow for a while.",
    );
    expect(timeout).toHaveBeenCalledWith(TEN_SECONDS);
  });
});
