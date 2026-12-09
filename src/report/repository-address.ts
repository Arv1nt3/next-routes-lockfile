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

// The value is never shown: a remote address with a token in it, or a token
// itself, may have been put in the wrong variable.
const describeRepository = (value: string | undefined): string => {
  if (value === undefined) {
    return "is not set";
  }
  return value === "" ? "is empty" : "holds a value of another shape";
};

// GitHub Actions sets both variables in every job, so a wrong value was put
// there by the workflow.
const problemOf = (
  variable: string,
  found: string,
  wanted: string,
): AddressProblem => ({
  problem: `\`${variable}\` ${found}, and it has to be ${wanted}. GitHub Actions sets it in every job: remove what changes it in the workflow.`,
});

// For an address over HTTP or HTTPS: plain HTTP only to this machine.
const isReachable = (protocol: string, hostname: string): boolean =>
  protocol === SECURE || THIS_MACHINE.has(hostname);

// What is wrong with an address that can be read, if anything.
const addressFlawOf = (text: string): string | undefined => {
  const { hostname, origin, password, protocol, username } = new URL(text);
  if (protocol !== SECURE && protocol !== PLAIN) {
    return "is not an HTTP or HTTPS address";
  }
  const shown = `is an address at \`${origin}\``;
  if (username !== "" || password !== "") {
    return `${shown} with a user name or a password in it`;
  }
  if (QUERY_OR_FRAGMENT.test(text)) {
    return `${shown} with a query or a fragment after it`;
  }
  return isReachable(protocol, hostname) ? undefined : shown;
};

// The token goes to this address with every request, so it has to travel
// over HTTPS. An address with a user name or a password in it is refused
// too: the token is what signs the requests in. A message shows no more of
// the value than the scheme, the server and the port of a web address: the
// rest may hold a secret, and the value may be a secret put in the wrong
// variable.
const flawOf = (text: string): string | undefined => {
  if (URL.canParse(text)) {
    return addressFlawOf(text);
  }
  return text === "" ? "is empty" : "is not a web address";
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
      describeRepository(repository),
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
