import type { Environment } from "../shared/environment.js";

/** Why the address of a repository cannot be made. */
interface AddressProblem {
  readonly problem: string;
}

const DEFAULT_API = "https://api.github.com";
// GitHub names a repository as `owner/name`.
const REPOSITORY_SHAPE = /^[^/]+\/[^/]+$/u;
const SECURE = "https:";
const PLAIN = "http:";
// Plain HTTP reaches only this machine, where a test server may answer.
const THIS_MACHINE = new Set(["127.0.0.1", "[::1]", "localhost"]);
// A query or a fragment would come before the path that is added.
const QUERY_OR_FRAGMENT = /[?#]/u;

const describeValue = (value: string): string =>
  value === "" ? "is empty" : `is \`${value}\``;

// GitHub Actions sets both variables in every job, so a wrong value was put
// there by the workflow.
const problemOf = (
  variable: string,
  value: string | undefined,
  wanted: string,
): AddressProblem => {
  const found = value === undefined ? "is not set" : describeValue(value);
  return {
    problem: `\`${variable}\` ${found}, and it has to be ${wanted}. GitHub Actions sets it in every job: remove what changes it in the workflow.`,
  };
};

const isReachable = (protocol: string, hostname: string): boolean =>
  protocol === SECURE || (protocol === PLAIN && THIS_MACHINE.has(hostname));

// The token goes to this address with every request, so it has to travel
// over HTTPS. An address with a user name or a password in it is refused
// too: the token is what signs the requests in.
const isApiAddress = (text: string): boolean => {
  if (!URL.canParse(text) || QUERY_OR_FRAGMENT.test(text)) {
    return false;
  }
  const { hostname, password, protocol, username } = new URL(text);
  return isReachable(protocol, hostname) && username === "" && password === "";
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
      repository,
      "the repository, as `owner/name`",
    );
  }
  // Without the variable the command runs outside GitHub Actions, where the
  // API of github.com is the one to use.
  const api = environment["GITHUB_API_URL"] ?? DEFAULT_API;
  if (!isApiAddress(api)) {
    return problemOf(
      "GITHUB_API_URL",
      api,
      "the address of the GitHub API over HTTPS, such as `https://api.github.com`",
    );
  }
  return `${api}/repos/${repository}`;
};

export { repositoryAddressOf };
