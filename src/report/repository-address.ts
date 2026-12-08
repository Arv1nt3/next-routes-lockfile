import type { Environment } from "../shared/environment.js";

/** Why the address of a repository cannot be made. */
interface AddressProblem {
  readonly problem: string;
}

const DEFAULT_API = "https://api.github.com";
// GitHub names a repository as `owner/name`.
const REPOSITORY_SHAPE = /^[^/]+\/[^/]+$/u;
const WEB_ADDRESS = /^https?:\/\//u;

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

const isWebAddress = (text: string): boolean =>
  WEB_ADDRESS.test(text) && URL.canParse(text);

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
  if (!isWebAddress(api)) {
    return problemOf(
      "GITHUB_API_URL",
      api,
      "the address of the GitHub API, such as `https://api.github.com`",
    );
  }
  return `${api}/repos/${repository}`;
};

export { repositoryAddressOf };
