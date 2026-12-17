import { describe, expect, it, vi } from "vitest";
import type { CallGitHub } from "./github-api.js";
import { DRIFT_REPORT } from "./report.fixtures.js";
import { commentThrough } from "./pull-request.fixtures.js";
import { fakeGitHub } from "./comment.fixtures.js";
import { markerOf } from "./comment-text.js";

vi.setConfig({ testTimeout: 1000 });

const PAGE_SIZE = 100;
const LAST_SHORT = 99;
const PART = 30;
const EXTRA = 101;
const PREVIOUS = '<https://api.github.com/repos/next/shop?page=1>; rel="prev"';
const NEXT = '<https://outside.invalid/secret>; rel="next"';
const URL =
  "https://api.github.com/repos/acme/shop/issues/7/comments?per_page=100&page=";
const NOTICE =
  "GitHub returned an incomplete comment page. A new comment could duplicate an earlier report. Check the job summary and rerun the job.";

const firstPage =
  (call: CallGitHub, link: string): CallGitHub =>
  async (request) => {
    const answer = await call(request);
    return request.url.endsWith("page=1")
      ? { ...answer, headers: { link } }
      : answer;
  };

describe("a partial comment page that still links to another page", () => {
  it.each<{ readonly length: number; readonly link: string }>([
    { length: 0, link: NEXT },
    { length: PART, link: "<other>; rel=next" },
    { length: LAST_SHORT, link: `${PREVIOUS}, <more>; REL = NEXT` },
    { length: 0, link: '<more>; rel="prev next"' },
    { length: 0, link: '<more>; rel="next last"' },
    { length: 0, link: "<more>; rel      =    next" },
  ])(
    "does not post after $length entries with $link",
    async ({ length, link }) => {
      expect.hasAssertions();

      const github = fakeGitHub(Array.from({ length }, () => "unrelated"));
      const result = await commentThrough(
        DRIFT_REPORT,
        firstPage(github.call, link),
      );

      expect(github.calls.map(({ url }) => url)).toStrictEqual([`${URL}1`]);
      expect(result.errors()).toContain(NOTICE);
    },
  );

  it("does not replace a marker from a partial response", async () => {
    expect.hasAssertions();

    const github = fakeGitHub([markerOf("next-routes.lock")]);
    const result = await commentThrough(
      DRIFT_REPORT,
      firstPage(github.call, NEXT),
    );

    expect(github.calls.map(({ method }) => method)).toStrictEqual(["GET"]);
    expect(result.errors()).toContain(NOTICE);
  });
});

describe("complete comment pages", () => {
  it.each([
    PREVIOUS,
    "<other>; rel=nextpage",
    "<other>; rel=notnext",
    '<other>; rel="notnext"',
    '<other>; myrel="next"',
    '<other>; rel="prev"; title="next"',
  ])("can post with an unrelated link %s", async (link) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const result = await commentThrough(
      DRIFT_REPORT,
      firstPage(github.call, link),
    );

    expect(github.calls.map(({ method }) => method)).toStrictEqual([
      "GET",
      "POST",
    ]);
    expect(result.errors()).toBe("");
  });

  it("always computes the next URL from the configured repository", async () => {
    expect.hasAssertions();

    const first = Array.from({ length: PAGE_SIZE }, () => "unrelated");
    const github = fakeGitHub([...first, markerOf("next-routes.lock")]);
    const result = await commentThrough(
      DRIFT_REPORT,
      firstPage(github.call, NEXT),
    );

    expect(github.calls.map(({ url }) => url)).toStrictEqual([
      `${URL}1`,
      `${URL}2`,
      `https://api.github.com/repos/acme/shop/issues/comments/${String(EXTRA)}`,
    ]);
    expect(result.errors()).toBe("");
  });
});
