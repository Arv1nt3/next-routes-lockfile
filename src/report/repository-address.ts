import type { Environment } from "../shared/environment.js";

/** Why the address of a repository cannot be made. */
interface AddressProblem {
  readonly problem: string;
}

const DEFAULT_API = "https://api.github.com";
// GitHub names a repository as `owner/name`. Both are made of letters,
// digits, `-`, `_`, and `.` in a name, which cannot be `.` or `..`: each
// goes into the path of a request as it is.
const REPOSITORY_SHAPE = /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/u;
const SECURE = "https:";
const PLAIN = "http:";
// Plain HTTP reaches only this machine, where a test server may answer.
const THIS_MACHINE = new Set(["127.0.0.1", "[::1]", "localhost"]);
// A query or a fragment would come before the path that is added.
const QUERY_OR_FRAGMENT = /[?#]/u;
const TRAILING_SLASHES = /\/+$/u;

const describeValue = (value: string): string =>
  value === "" ? "is empty" : `is \`${value}\``;

// GitHub Actions sets both variables in every job, so a wrong value was put
// there by the workflow.
const problemOf = (
  variable: string,
  found: string,
  wanted: string,
): AddressProblem => ({
  problem: `\`${variable}\` ${found}, and it has to be ${wanted}. GitHub Actions sets it in every job: remove what changes it in the workflow.`,
});

const isReachable = (protocol: string, hostname: string): boolean =>
  protocol === SECURE || (protocol === PLAIN && THIS_MACHINE.has(hostname));

// The parts of an address that name the server, without the user name, the
// password, the query and the fragment, which may hold a secret.
const shownAddressOf = (text: string): string => {
  const url = new URL(text);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return `is \`${url.href}\``;
};

// The token goes to this address with every request, so it has to travel
// over HTTPS. An address with a user name or a password in it is refused
// too: the token is what signs the requests in. A message never shows a
// value that is not an address, or the parts of one that may hold a secret:
// the value may be a secret put in the wrong variable.
const flawOf = (text: string): string | undefined => {
  if (!URL.canParse(text)) {
    return text === "" ? "is empty" : "is not a web address";
  }
  const { hostname, password, protocol, username } = new URL(text);
  const shown = shownAddressOf(text);
  if (username !== "" || password !== "") {
    return `${shown} with a user name or a password in it`;
  }
  if (QUERY_OR_FRAGMENT.test(text)) {
    return `${shown} with a query or a fragment after it`;
  }
  return isReachable(protocol, hostname) ? undefined : shown;
};

// An address may end in a slash, which the path that is added starts with.
const baseOf = (api: string): string => {
  const { origin, pathname } = new URL(api);
  return `${origin}${pathname.replace(TRAILING_SLASHES, "")}`;
};

/**
 * Gives the address of the repository of a job in the GitHub API, from the
 * variables that GitHub Actions sets. A value that cannot make an address is
 * named here, before a request would fail with an error about a URL.
 * @param environment - The environment of the job.
 * @returns The address, or what is wrong with the variables.
 */
const repositoryAddressOf = (
  environment: Environment,
): AddressProblem | string => {
  const repository = environment["GITHUB_REPOSITORY"];
  // A variable that is not set reads as `undefined`, which has no slash.
  if (!REPOSITORY_SHAPE.test(String(repository))) {
    return problemOf(
      "GITHUB_REPOSITORY",
      repository === undefined ? "is not set" : describeValue(repository),
      "the repository, as `owner/name`",
    );
  }
  // Without the variable the command runs outside GitHub Actions, where the
  // API of github.com is the one to use.
  const api = environment["GITHUB_API_URL"] ?? DEFAULT_API;
  const flaw = flawOf(api);
  if (flaw !== undefined) {
    return problemOf(
      "GITHUB_API_URL",
      flaw,
      "the address of the GitHub API over HTTPS, such as `https://api.github.com`",
    );
  }
  return `${baseOf(api)}/repos/${repository}`;
};

export { repositoryAddressOf };
