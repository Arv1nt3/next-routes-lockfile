import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../shared/environment.js";
import { repositoryAddressOf } from "./repository-address.js";

/** Variables of a job, and the address of its repository in the API. */
interface AddressCase {
  readonly address: string;
  readonly environment: Environment;
}

/** Variables of a job, and what the problem with them says. */
interface ProblemCase {
  readonly environment: Environment;
  readonly said: string;
}

vi.setConfig({ testTimeout: 1000 });

const REMEDY =
  "GitHub Actions sets it in every job: remove what changes it in the workflow.";
const OWNER_AND_NAME = "and it has to be the repository, as `owner/name`.";
const API_ADDRESS =
  "and it has to be the address of the GitHub API over HTTPS, such as `https://api.github.com`.";
const WITH_CREDENTIALS = "with a user name or a password in it";
const WITH_QUERY = "with a query or a fragment after it";

const expectApiProblem = ({ environment, said }: ProblemCase): void => {
  expect(
    repositoryAddressOf({ ...environment, GITHUB_REPOSITORY: "acme/shop" }),
  ).toStrictEqual({
    problem: `\`GITHUB_API_URL\` ${said}, ${API_ADDRESS} ${REMEDY}`,
  });
};

const expectAddress = ({ address, environment }: AddressCase): void => {
  expect(repositoryAddressOf(environment)).toBe(address);
};

describe("repositoryAddressOf with the names GitHub gives", () => {
  it.each<AddressCase>([
    {
      address: "https://api.github.com/repos/acme/shop",
      environment: { GITHUB_REPOSITORY: "acme/shop" },
    },
    {
      address: "https://api.github.com/repos/my_org-2/my.shop-v2_x",
      environment: { GITHUB_REPOSITORY: "my_org-2/my.shop-v2_x" },
    },
    {
      address: "https://api.github.com/repos/acme/.github",
      environment: { GITHUB_REPOSITORY: "acme/.github" },
    },
  ])("gives $address for $environment", (wanted) => {
    expect.hasAssertions();

    expectAddress(wanted);
  });
});

describe(repositoryAddressOf, () => {
  it.each<AddressCase>([
    {
      address: "https://github.example.com/api/v3/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "https://github.example.com/api/v3",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
    {
      address: "https://github.example.com/api/v3/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "https://github.example.com/api/v3/",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
    {
      address: "http://127.0.0.1:8080/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "http://127.0.0.1:8080//",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
    {
      address: "http://[::1]:8080/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "http://[::1]:8080",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
    {
      address: "http://localhost/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "http://localhost",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
  ])("gives $address for $environment", (wanted) => {
    expect.hasAssertions();

    expectAddress(wanted);
  });
});

const repositoryProblem = (said: string): { readonly problem: string } => ({
  problem: `\`GITHUB_REPOSITORY\` ${said}, ${OWNER_AND_NAME} ${REMEDY}`,
});

describe("repositoryAddressOf with a repository it cannot name", () => {
  it.each<ProblemCase>([
    { environment: {}, said: "is not set" },
    { environment: { GITHUB_REPOSITORY: "" }, said: "is empty" },
  ])("says the variable $said", ({ environment, said }) => {
    expect.hasAssertions();

    expect(repositoryAddressOf(environment)).toStrictEqual(
      repositoryProblem(said),
    );
  });

  it.each([
    "acme",
    "acme/",
    "/shop",
    "a/b/c",
    "acme/my shop",
    "acme/.",
    "acme/..",
    "a.b/shop",
    "acme/shop?x",
    "https://x-access-token:ghp_secret@github.com/acme/shop.git",
  ])("refuses %j without showing it", (repository) => {
    expect.hasAssertions();

    const problem = repositoryAddressOf({ GITHUB_REPOSITORY: repository });

    expect(problem).toStrictEqual(
      repositoryProblem("holds a value of another shape"),
    );
    expect(JSON.stringify(problem)).not.toContain(repository);
  });
});

describe("repositoryAddressOf with an API that is not a web address", () => {
  it.each<ProblemCase>([
    { environment: { GITHUB_API_URL: "" }, said: "is empty" },
    {
      environment: { GITHUB_API_URL: "api.github.com" },
      said: "is not a web address",
    },
    {
      environment: { GITHUB_API_URL: "http://" },
      said: "is not a web address",
    },
    {
      environment: { GITHUB_API_URL: "ghp_secret0123456789" },
      said: "is not a web address",
    },
  ])("says the variable $said, without its value", (problem) => {
    expect.hasAssertions();

    expectApiProblem(problem);
  });
});

describe("repositoryAddressOf with an API that is not HTTP", () => {
  it.each([
    "ftp://api.github.com",
    "git+https://a.b",
    "ftp://localhost",
    "mailto:ghp_secret@example.com",
    "data:text/plain,ghp_secret",
  ])("refuses %j without showing it", (address) => {
    expect.hasAssertions();

    expectApiProblem({
      environment: { GITHUB_API_URL: address },
      said: "is not an HTTP or HTTPS address",
    });
  });
});

describe("repositoryAddressOf with an API it refuses", () => {
  it.each<ProblemCase>([
    {
      environment: { GITHUB_API_URL: "http://github.example.com/api/v3" },
      said: "is an address at `http://github.example.com`",
    },
    {
      environment: { GITHUB_API_URL: "http://github.example.com/ghp_secret" },
      said: "is an address at `http://github.example.com`",
    },
    {
      environment: { GITHUB_API_URL: "https://me@github.example.com" },
      said: `is an address at \`https://github.example.com\` ${WITH_CREDENTIALS}`,
    },
    {
      environment: { GITHUB_API_URL: "https://:key@github.example.com:8443" },
      said: `is an address at \`https://github.example.com:8443\` ${WITH_CREDENTIALS}`,
    },
    {
      environment: {
        GITHUB_API_URL: "https://me:key@github.example.com/api/v3?a=b#c",
      },
      said: `is an address at \`https://github.example.com\` ${WITH_CREDENTIALS}`,
    },
    {
      environment: { GITHUB_API_URL: "https://api.github.com?" },
      said: `is an address at \`https://api.github.com\` ${WITH_QUERY}`,
    },
    {
      environment: { GITHUB_API_URL: "https://api.github.com#" },
      said: `is an address at \`https://api.github.com\` ${WITH_QUERY}`,
    },
    {
      environment: { GITHUB_API_URL: "https://github.example.com/v3?key=a#b" },
      said: `is an address at \`https://github.example.com\` ${WITH_QUERY}`,
    },
  ])("says the variable $said", (problem) => {
    expect.hasAssertions();

    expectApiProblem(problem);
  });
});
