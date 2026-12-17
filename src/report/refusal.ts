import { ADVISORY_URL, ISSUES_URL } from "../shared/links.js";
import { isList, isRecord } from "../shared/guards.js";
import type { GitHubAnswer } from "./github-api.js";

type Headers = GitHubAnswer["headers"];

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

// GitHub names in `errors` what it could not take, and that list can be long.
// A warning is one line of the log, so it keeps the start of the list.
const ERRORS_ROOM = 300;
const ELLIPSIS = "…";
const FULL_STOP = /\.$/u;
const SECONDS = /^\d+$/u;
const RATE_LIMIT = /rate limit/iu;

const TOKEN_HINT = `GitHub did not accept the token: it has expired, it was revoked, or it is for another GitHub server. Give the step the token of the job, \`\${{ github.token }}\`, or a new one.`;
const PERMISSION_HINT =
  "The job needs the permission `pull-requests: write`, and a pull request from a fork does not get it.";
// GitHub answers 404 for what the token may not see, so that a token cannot
// learn what exists, and for what does not exist.
const MISSING_HINT = `GitHub gives that answer as well for a repository, a pull request or an API address that does not exist: check that \`GITHUB_REPOSITORY\`, \`GITHUB_REF\` and \`GITHUB_API_URL\` name this pull request. ${PERMISSION_HINT}`;
const OUTAGE_HINT =
  "GitHub could not handle the request just now. Run the job again.";
const BUG_HINT = `GitHub did not take the request that next-routes-lockfile sent. Before reporting it at ${ISSUES_URL}, remove private details from this message. Report security issues privately at ${ADVISORY_URL}.`;
const RATE_LIMIT_HINT =
  "GitHub limits how many requests a token may send, and this token has sent too many.";

const messageIn = (body: unknown): string =>
  isRecord(body) && typeof body["message"] === "string" ? body["message"] : "";

// An entry of `errors` is a text, or a record that names what was wrong.
const describeError = (entry: unknown): string => {
  if (!isRecord(entry)) {
    return typeof entry === "string" ? entry : "";
  }
  const { code, field, message, resource } = entry;
  return typeof message === "string"
    ? message
    : [resource, field, code]
        .filter((part) => typeof part === "string")
        .join(" ");
};

const bounded = (text: string): string =>
  text.length > ERRORS_ROOM
    ? `${text.slice(0, ERRORS_ROOM - ELLIPSIS.length).replaceAll(/\p{Cs}/gu, "")}${ELLIPSIS}`
    : text;

const errorsIn = (body: unknown): string => {
  const errors = isRecord(body) ? body["errors"] : undefined;
  const described = isList(errors)
    ? errors.map((entry) => describeError(entry)).filter((text) => text !== "")
    : [];
  return bounded(described.join("; "));
};

// What GitHub said, without the full stop that would end up inside brackets.
const saidBy = (body: unknown): string => {
  const said = [messageIn(body).replace(FULL_STOP, ""), errorsIn(body)]
    .filter((part) => part !== "")
    .join(": ");
  return said === "" ? "" : ` (${said})`;
};

// GitHub answers 429 or 403 to a token that went over a limit. A 429 means
// nothing else. A 403 is a limit only when it says so: a primary limit sets
// `x-ratelimit-remaining` to 0, and a secondary one says so in its message
// and may ask, in `retry-after`, for how many seconds to wait.
const isRateLimited = ({ body, headers, status }: GitHubAnswer): boolean =>
  status === TOO_MANY_REQUESTS ||
  (status === FORBIDDEN &&
    (headers["retry-after"] !== undefined ||
      headers["x-ratelimit-remaining"] === "0" ||
      RATE_LIMIT.test(messageIn(body))));

const waitOf = (headers: Headers): string => {
  // A header that is not there reads as `undefined`, which has no digits.
  const seconds = String(headers["retry-after"]);
  if (SECONDS.test(seconds)) {
    const unit = seconds === "1" ? "second" : "seconds";
    return `Wait ${seconds} ${unit}, as GitHub asks, then run the job again.`;
  }
  // A primary limit counts the requests of an hour.
  return headers["x-ratelimit-remaining"] === "0"
    ? "The count starts again within the hour: run the job again then."
    : "Wait at least a minute, then run the job again.";
};

const hintOf = (answer: GitHubAnswer): string => {
  const { headers, status } = answer;
  if (isRateLimited(answer)) {
    return `${RATE_LIMIT_HINT} ${waitOf(headers)}`;
  }
  if (status === UNAUTHORIZED) {
    return TOKEN_HINT;
  }
  if (status === FORBIDDEN) {
    return PERMISSION_HINT;
  }
  if (status === NOT_FOUND) {
    return MISSING_HINT;
  }
  return status >= SERVER_ERROR ? OUTAGE_HINT : BUG_HINT;
};

/**
 * Says why GitHub refused a request, in its words, and what to do about it.
 * @param answer - The answer of GitHub, which says no.
 * @returns The text of the warning.
 */
const refusalOf = (answer: GitHubAnswer): string =>
  `GitHub answered ${String(answer.status)}${saidBy(answer.body)}. ${hintOf(answer)}`;

export { refusalOf };
