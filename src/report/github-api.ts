import { reasonOf } from "../shared/errors.js";

/** A request that reads from the GitHub API. */
interface ReadCall {
  readonly method: "GET";
  readonly token: string;
  readonly url: string;
}

/** A request that writes to the GitHub API. */
interface WriteCall {
  /** The fields that are sent, as JSON. */
  readonly json: Readonly<Record<string, string>>;
  readonly method: "PATCH" | "POST";
  readonly token: string;
  readonly url: string;
}

type GitHubCall = ReadCall | WriteCall;

/** What the GitHub API answered. */
interface GitHubAnswer {
  /** The JSON of the answer, parsed; undefined when the answer is not JSON. */
  readonly body: unknown;
  /** The headers of the answer, by their names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly status: number;
}

/** Sends one request to the GitHub API. */
type CallGitHub = (call: GitHubCall) => Promise<GitHubAnswer>;

// A job waits for this request. A GitHub that does not answer must not keep
// it waiting for long.
const TIMEOUT_MILLISECONDS = 10_000;
const MILLISECONDS_PER_SECOND = 1000;

// What every request says about itself and about the answer it wants.
const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "next-routes-lockfile",
  "x-github-api-version": "2022-11-28",
};
const JSON_CONTENT = { "content-type": "application/json" };

const parseJson = (text: string): unknown => {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    // A proxy or an outage answers with a page of HTML, which has no JSON.
  }
  return undefined;
};

// Node.js says only that an operation was aborted when a request runs out of
// time, and a request that got no answer says only "fetch failed" with the
// reason in its cause.
const noAnswerOf = (error: unknown, timedOut: boolean): string =>
  timedOut
    ? `GitHub did not answer within ${String(TIMEOUT_MILLISECONDS / MILLISECONDS_PER_SECOND)} seconds. Run the job again; GitHub may be slow for a while.`
    : `The request to GitHub got no answer: ${reasonOf(error)}. Check that \`GITHUB_API_URL\` is the address of the API of your GitHub, then run the job again.`;

// Only a request that writes has something to send, and it says what.
const requestOf = (call: GitHubCall): RequestInit => {
  const authorization = `Bearer ${call.token}`;
  return call.method === "GET"
    ? { headers: { ...HEADERS, authorization }, method: call.method }
    : {
        body: JSON.stringify(call.json),
        headers: { ...HEADERS, ...JSON_CONTENT, authorization },
        method: call.method,
      };
};

/**
 * Sends one request to the GitHub API, with what Node.js has built in.
 * @param call - The request.
 * @returns The status and the JSON of the answer. An answer that says no is
 *   an answer too: only a request that got none is rejected, with an error
 *   whose message says why and what to do.
 */
const callGitHub: CallGitHub = async (call) => {
  const signal = AbortSignal.timeout(TIMEOUT_MILLISECONDS);
  try {
    const response = await fetch(call.url, { ...requestOf(call), signal });
    const text = await response.text();
    return {
      body: parseJson(text),
      headers: Object.fromEntries(response.headers),
      status: response.status,
    };
  } catch (error) {
    throw new Error(noAnswerOf(error, signal.aborted), { cause: error });
  }
};

export { callGitHub };
export type { CallGitHub, GitHubAnswer, GitHubCall };
