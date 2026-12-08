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
  readonly status: number;
}

/** Sends one request to the GitHub API. */
type CallGitHub = (call: GitHubCall) => Promise<GitHubAnswer>;

// A job waits for this request. A GitHub that does not answer must not keep
// it waiting for long.
const TIMEOUT_MILLISECONDS = 10_000;

const parseJson = (text: string): unknown => {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    // A proxy or an outage answers with a page of HTML.
    return undefined;
  }
};

/**
 * Sends one request to the GitHub API, with what Node.js has built in.
 * @param call - The request.
 * @returns The status and the JSON of the answer. An answer that says no is
 *   an answer too: only a request that got none is rejected.
 */
const callGitHub: CallGitHub = async (call) => {
  const response = await fetch(call.url, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${call.token}`,
      "content-type": "application/json",
      "user-agent": "next-routes-lockfile",
      "x-github-api-version": "2022-11-28",
    },
    method: call.method,
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
    ...(call.method === "GET" ? {} : { body: JSON.stringify(call.json) }),
  });
  return { body: parseJson(await response.text()), status: response.status };
};

export { callGitHub };
export type { CallGitHub, GitHubAnswer, GitHubCall };
