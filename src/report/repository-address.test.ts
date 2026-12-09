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

describe(repositoryAddressOf, () => {
  it.each<AddressCase>([
    {
      address: "https://api.github.com/repos/acme/shop",
      environment: { GITHUB_REPOSITORY: "acme/shop" },
    },
    {
      address: "https://github.example.com/api/v3/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "https://github.example.com/api/v3",
        GITHUB_REPOSITORY: "acme/shop",
      },
    },
    {
      address: "http://127.0.0.1:8080/repos/acme/shop",
      environment: {
        GITHUB_API_URL: "http://127.0.0.1:8080",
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
  ])("gives $address for $environment", ({ address, environment }) => {
    expect.hasAssertions();

    expect(repositoryAddressOf(environment)).toBe(address);
  });
});

describe("repositoryAddressOf with a repository it cannot name", () => {
  it.each<ProblemCase>([
    { environment: {}, said: "is not set" },
    { environment: { GITHUB_REPOSITORY: "" }, said: "is empty" },
    { environment: { GITHUB_REPOSITORY: "acme" }, said: "is `acme`" },
    { environment: { GITHUB_REPOSITORY: "acme/" }, said: "is `acme/`" },
    { environment: { GITHUB_REPOSITORY: "/shop" }, said: "is `/shop`" },
    { environment: { GITHUB_REPOSITORY: "a/b/c" }, said: "is `a/b/c`" },
  ])("says the variable $said", ({ environment, said }) => {
    expect.hasAssertions();

    expect(repositoryAddressOf(environment)).toStrictEqual({
      problem: `\`GITHUB_REPOSITORY\` ${said}, ${OWNER_AND_NAME} ${REMEDY}`,
    });
  });
});

describe("repositoryAddressOf with an API that is not a web address", () => {
  it.each<ProblemCase>([
    { environment: { GITHUB_API_URL: "" }, said: "is empty" },
    {
      environment: { GITHUB_API_URL: "api.github.com" },
      said: "is `api.github.com`",
    },
    {
      environment: { GITHUB_API_URL: "ftp://api.github.com" },
      said: "is `ftp://api.github.com`",
    },
    { environment: { GITHUB_API_URL: "http://" }, said: "is `http://`" },
    {
      environment: { GITHUB_API_URL: "git+https://a.b" },
      said: "is `git+https://a.b`",
    },
    {
      environment: { GITHUB_API_URL: "ftp://localhost" },
      said: "is `ftp://localhost`",
    },
    {
      environment: { GITHUB_API_URL: "http://github.example.com/api/v3" },
      said: "is `http://github.example.com/api/v3`",
    },
    {
      environment: { GITHUB_API_URL: "https://me@github.example.com" },
      said: "is `https://me@github.example.com`",
    },
    {
      environment: { GITHUB_API_URL: "https://:key@github.example.com" },
      said: "is `https://:key@github.example.com`",
    },
    {
      environment: { GITHUB_API_URL: "https://api.github.com?" },
      said: "is `https://api.github.com?`",
    },
    {
      environment: { GITHUB_API_URL: "https://api.github.com#" },
      said: "is `https://api.github.com#`",
    },
  ])("says the variable $said", ({ environment, said }) => {
    expect.hasAssertions();

    expect(
      repositoryAddressOf({ ...environment, GITHUB_REPOSITORY: "acme/shop" }),
    ).toStrictEqual({
      problem: `\`GITHUB_API_URL\` ${said}, ${API_ADDRESS} ${REMEDY}`,
    });
  });
});
