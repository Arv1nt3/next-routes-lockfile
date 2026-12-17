import { describe, expect, it, vi } from "vitest";
import type { GitHubAnswer } from "./github-api.js";
import { refusalOf } from "./refusal.js";

vi.setConfig({ testTimeout: 1000 });

/** An answer of GitHub that says no, and the warning about it. */
interface RefusalCase {
  readonly answer: GitHubAnswer;
  readonly said: string;
}

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const UNPROCESSABLE = 422;
const TOO_MANY_REQUESTS = 429;
const BEFORE_SERVER_ERROR = 499;
const SERVER_ERROR = 500;
const UNAVAILABLE = 503;

const TOKEN_HINT = `GitHub did not accept the token: it has expired, it was revoked, or it is for another GitHub server. Give the step the token of the job, \`\${{ github.token }}\`, or a new one.`;
const PERMISSION_HINT =
  "The job needs the permission `pull-requests: write`, and a pull request from a fork does not get it.";
const MISSING_HINT = `GitHub gives that answer as well for a repository, a pull request or an API address that does not exist: check that \`GITHUB_REPOSITORY\`, \`GITHUB_REF\` and \`GITHUB_API_URL\` name this pull request. ${PERMISSION_HINT}`;
const OUTAGE_HINT =
  "GitHub could not handle the request just now. Run the job again.";
const BUG_HINT =
  "GitHub did not take the request that next-routes-lockfile sent. Before reporting it at https://github.com/Arv1nt3/next-routes-lockfile/issues, remove private details from this message. Report security issues privately at https://github.com/Arv1nt3/next-routes-lockfile/security/advisories/new.";
const LIMITED =
  "GitHub limits how many requests a token may send, and this token has sent too many.";
const SECONDARY = "You have exceeded a secondary rate limit.";
const A_MINUTE = "Wait at least a minute, then run the job again.";
const AN_HOUR =
  "The count starts again within the hour: run the job again then.";
// What GitHub answers to a comment that it cannot take.
const VALIDATION = { message: "Validation Failed" };
const TOO_LONG = "Body is too long (maximum is 65536 characters)";
// Longer than a warning keeps of the reasons.
const LONG_LIST = 40;
// How many characters of the reasons a warning keeps.
const ERRORS_ROOM = 300;
const ELLIPSIS = "…";

const answerOf = (
  status: number,
  body: unknown,
  headers: GitHubAnswer["headers"] = {},
): GitHubAnswer => ({ body, headers, status });

describe(refusalOf, () => {
  it.each<RefusalCase>([
    {
      answer: answerOf(UNAUTHORIZED, { message: "Bad credentials" }),
      said: `401 (Bad credentials). ${TOKEN_HINT}`,
    },
    { answer: answerOf(FORBIDDEN, {}), said: `403. ${PERMISSION_HINT}` },
    { answer: answerOf(NOT_FOUND, {}), said: `404. ${MISSING_HINT}` },
    {
      answer: answerOf(SERVER_ERROR, "Bad gateway"),
      said: `500. ${OUTAGE_HINT}`,
    },
    {
      answer: answerOf(UNAVAILABLE, { message: true }),
      said: `503. ${OUTAGE_HINT}`,
    },
    {
      answer: answerOf(BEFORE_SERVER_ERROR, []),
      said: `499. ${BUG_HINT}`,
    },
    {
      answer: answerOf(UNPROCESSABLE, VALIDATION),
      said: `422 (Validation Failed). ${BUG_HINT}`,
    },
  ])("says $said", ({ answer, said }) => {
    expect.hasAssertions();

    expect(refusalOf(answer)).toBe(`GitHub answered ${said}`);
  });

  it("keeps the full stops inside the words of GitHub", () => {
    expect.hasAssertions();

    expect(refusalOf(answerOf(FORBIDDEN, { message: "Not. Allowed." }))).toBe(
      `GitHub answered 403 (Not. Allowed). ${PERMISSION_HINT}`,
    );
  });
});

describe("refusalOf for a token that sent too many requests", () => {
  it.each<RefusalCase>([
    {
      answer: answerOf(FORBIDDEN, { message: SECONDARY }),
      said: `403 (You have exceeded a secondary rate limit). ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(TOO_MANY_REQUESTS, { message: SECONDARY }),
      said: `429 (You have exceeded a secondary rate limit). ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(FORBIDDEN, {}, { "retry-after": "60" }),
      said: `403. ${LIMITED} Wait 60 seconds, as GitHub asks, then run the job again.`,
    },
    {
      answer: answerOf(TOO_MANY_REQUESTS, {}, { "retry-after": "a minute" }),
      said: `429. ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(TOO_MANY_REQUESTS, {}, { "retry-after": "in 60" }),
      said: `429. ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(TOO_MANY_REQUESTS, {}, { "retry-after": "60 s" }),
      said: `429. ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(FORBIDDEN, {}, { "x-ratelimit-remaining": "0" }),
      said: `403. ${LIMITED} ${AN_HOUR}`,
    },
    {
      answer: answerOf(FORBIDDEN, {}, { "x-ratelimit-remaining": "10" }),
      said: `403. ${PERMISSION_HINT}`,
    },
    // Another status with the same words is not a limit.
    {
      answer: answerOf(
        UNPROCESSABLE,
        { message: "Rate Limit" },
        {
          "retry-after": "60",
        },
      ),
      said: `422 (Rate Limit). ${BUG_HINT}`,
    },
  ])("says $said", ({ answer, said }) => {
    expect.hasAssertions();

    expect(refusalOf(answer)).toBe(`GitHub answered ${said}`);
  });
});

// A 429 is a limit whatever comes with it.
describe("refusalOf for a 429 alone", () => {
  it.each<RefusalCase>([
    {
      answer: answerOf(TOO_MANY_REQUESTS, { message: "Too Many Requests" }),
      said: `429 (Too Many Requests). ${LIMITED} ${A_MINUTE}`,
    },
    {
      answer: answerOf(TOO_MANY_REQUESTS, ""),
      said: `429. ${LIMITED} ${A_MINUTE}`,
    },
  ])("says $said without the headers of a limit", ({ answer, said }) => {
    expect.hasAssertions();

    expect(refusalOf(answer)).toBe(`GitHub answered ${said}`);
  });
});

describe("refusalOf with the reasons that GitHub lists", () => {
  it.each<RefusalCase>([
    {
      answer: answerOf(UNPROCESSABLE, {
        ...VALIDATION,
        errors: [{ code: "custom", field: "body", message: TOO_LONG }],
      }),
      said: `422 (Validation Failed: ${TOO_LONG}). ${BUG_HINT}`,
    },
    {
      answer: answerOf(UNPROCESSABLE, {
        ...VALIDATION,
        errors: [
          { code: "missing_field", field: "body", resource: "IssueComment" },
          "locked",
          true,
          { message: true },
        ],
      }),
      said: `422 (Validation Failed: IssueComment body missing_field; locked). ${BUG_HINT}`,
    },
    {
      answer: answerOf(UNPROCESSABLE, { errors: ["locked"] }),
      said: `422 (locked). ${BUG_HINT}`,
    },
    {
      answer: answerOf(UNPROCESSABLE, { ...VALIDATION, errors: "locked" }),
      said: `422 (Validation Failed). ${BUG_HINT}`,
    },
  ])("says $said", ({ answer, said }) => {
    expect.hasAssertions();

    expect(refusalOf(answer)).toBe(`GitHub answered ${said}`);
  });
});

describe("refusalOf with a long list of reasons", () => {
  it("keeps Unicode characters whole around the limit", () => {
    expect.hasAssertions();

    const emoji = "😀";
    const prefix = "x".repeat(ERRORS_ROOM - emoji.length);
    const atLimit = prefix + emoji;

    expect(refusalOf(answerOf(UNPROCESSABLE, { errors: [atLimit] }))).toContain(
      `(${atLimit})`,
    );
    expect(
      refusalOf(answerOf(UNPROCESSABLE, { errors: [`${atLimit}x`] })),
    ).toContain(`(${prefix}…)`);
    expect(
      refusalOf(answerOf(UNPROCESSABLE, { errors: [`${prefix}x${emoji}`] })),
    ).toContain(`(${prefix}x…)`);
  });

  it.each([
    ["0", "seconds"],
    ["1", "second"],
    ["2", "seconds"],
  ])("uses the unit requested for %s", (duration, unit) => {
    expect.hasAssertions();

    const answer = answerOf(TOO_MANY_REQUESTS, {}, { "retry-after": duration });

    expect(refusalOf(answer)).toContain(`Wait ${duration} ${unit},`);
  });

  it("directs a server diagnostic to a private channel when appropriate", () => {
    expect.hasAssertions();

    const answer = answerOf(UNPROCESSABLE, {
      message: "Sample tenant id: blue-team",
    });

    expect(refusalOf(answer)).toBe(
      `GitHub answered 422 (Sample tenant id: blue-team). ${BUG_HINT}`,
    );
  });
});

describe("refusalOf with many reasons", () => {
  it("keeps the start of a long list", () => {
    expect.hasAssertions();

    const errors = Array.from({ length: LONG_LIST }, () => TOO_LONG);
    const said = refusalOf(answerOf(UNPROCESSABLE, { ...VALIDATION, errors }));
    const listed = Array.from({ length: LONG_LIST }, () => TOO_LONG)
      .join("; ")
      .slice(0, ERRORS_ROOM - ELLIPSIS.length);

    expect(said).toBe(
      `GitHub answered 422 (Validation Failed: ${listed}…). ${BUG_HINT}`,
    );
  });

  it("keeps a list that is exactly as long as allowed", () => {
    expect.hasAssertions();

    const reason = "x".repeat(ERRORS_ROOM);

    expect(refusalOf(answerOf(UNPROCESSABLE, { errors: [reason] }))).toBe(
      `GitHub answered 422 (${reason}). ${BUG_HINT}`,
    );
  });
});
