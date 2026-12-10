import { describe, expect, it, vi } from "vitest";
import {
  inputsOf,
  readRepositoryFile,
  readYamlFile,
  stepsOf,
} from "./workflow-files.fixtures.js";
import { VERSION } from "./version.js";

vi.setConfig({ testTimeout: 5000 });

// Named in package.json, and in the job of CI that runs the package on it.
const OLDEST_NODE = "22.12.0";

// A reference to a release of the package (`next-routes-lockfile@0.1.0`) or
// of the action (`Arv1nt3/next-routes-lockfile@v0.1.0`, or `@v0.1.0` alone in
// code), read whole: what follows the @ up to a space, a quote or a bracket,
// less the punctuation that ends a sentence. That is every number of a
// version with its prerelease and its build, as in `0.1.0-rc.2+ci.5`, a
// range of npm such as `^0.1.0`, or a ref that is no version, such as `main`
// or `v0.1.0/preview`, so that a reference to another release or to none
// never passes for this one.
const REFERENCE =
  /(?:Arv1nt3\/)?next-routes-lockfile@[^\s"'`()<>[\]]*(?<![!,.:;?])|(?<=`)@v\d[^\s`]*/gu;

// The forms in which the docs name this release: the action by its tag, and
// the package by its version. A ref that moves, such as `@main` or
// `@latest`, would run another release than the one the docs describe.
const THIS_RELEASE: ReadonlySet<string> = new Set([
  `Arv1nt3/next-routes-lockfile@v${VERSION}`,
  `@v${VERSION}`,
  `next-routes-lockfile@${VERSION}`,
]);

/** What the test needs of a reference it found. */
interface Found {
  /** The text that matched. */
  readonly 0: string;
}

const referencesIn = (text: string): string[] =>
  Array.from(text.matchAll(REFERENCE), (reference: Found) => reference[0]);

const referencesNamedIn = async (file: string): Promise<string[]> => {
  const text = await readRepositoryFile(file);
  return referencesIn(text);
};

const readManifest = async (): Promise<unknown> => {
  const text = await readRepositoryFile("package.json");
  return JSON.parse(text);
};

describe("the version", () => {
  it("is the version of the package", async () => {
    expect.hasAssertions();

    await expect(readManifest()).resolves.toMatchObject({ version: VERSION });
  });

  it("is the version that the action runs", async () => {
    expect.hasAssertions();

    await expect(readYamlFile("action.yml")).resolves.toMatchObject({
      inputs: { package: { default: `next-routes-lockfile@${VERSION}` } },
    });
  });

  it("allows the oldest Node.js that a job of CI sets up", async () => {
    expect.hasAssertions();

    const ci = await readYamlFile(".github/workflows/ci.yml");

    await expect(readManifest()).resolves.toMatchObject({
      engines: { node: `>=${OLDEST_NODE}` },
    });
    expect(stepsOf(ci).map((step) => inputsOf(step)["node-version"])).toContain(
      OLDEST_NODE,
    );
  });

  it("is the version of the action in the example of the README", async () => {
    expect.hasAssertions();

    await expect(readRepositoryFile("README.md")).resolves.toContain(
      `\n      - uses: Arv1nt3/next-routes-lockfile@v${VERSION}\n`,
    );
  });
});

describe("a reference to a release", () => {
  it.each([
    [
      "uses: Arv1nt3/next-routes-lockfile@v0.1.0-rc.1",
      "Arv1nt3/next-routes-lockfile@v0.1.0-rc.1",
    ],
    [
      "uses: Arv1nt3/next-routes-lockfile@main",
      "Arv1nt3/next-routes-lockfile@main",
    ],
    [
      "npx next-routes-lockfile@0.1.0-rc.2+ci.5 check",
      "next-routes-lockfile@0.1.0-rc.2+ci.5",
    ],
    ["npx next-routes-lockfile@0.1.0.1 check", "next-routes-lockfile@0.1.0.1"],
    ["npx next-routes-lockfile@latest check", "next-routes-lockfile@latest"],
    ["the moving tag `@v1`", "@v1"],
    ["Run next-routes-lockfile@0.1.0.", "next-routes-lockfile@0.1.0"],
    [
      "uses: Arv1nt3/next-routes-lockfile@v0.1.0/preview",
      "Arv1nt3/next-routes-lockfile@v0.1.0/preview",
    ],
    ["the branch `@v0.1.0/preview`", "@v0.1.0/preview"],
    [
      'uses: "Arv1nt3/next-routes-lockfile@v0.1.0"',
      "Arv1nt3/next-routes-lockfile@v0.1.0",
    ],
    ["npx next-routes-lockfile@^0.1.0 check", "next-routes-lockfile@^0.1.0"],
    ["npx next-routes-lockfile@~0.1.0 check", "next-routes-lockfile@~0.1.0"],
    ["(next-routes-lockfile@0.1.0)", "next-routes-lockfile@0.1.0"],
    ["npx next-routes-lockfile@ check", "next-routes-lockfile@"],
  ])("in %s is %s", (text, reference) => {
    expect.hasAssertions();

    expect(referencesIn(text)).toStrictEqual([reference]);
  });

  it("is not read in a name without a ref, or in an address", () => {
    expect.hasAssertions();

    expect(
      referencesIn(
        "npx next-routes-lockfile check, https://github.com/Arv1nt3/next-routes-lockfile#readme, user@v1.example",
      ),
    ).toStrictEqual([]);
  });
});

describe("the references to a release in the README and the action", () => {
  it("all name this release", async () => {
    expect.hasAssertions();

    const named = await Promise.all([
      referencesNamedIn("README.md"),
      referencesNamedIn("action.yml"),
    ]);
    const references = named.flat();

    expect(references).not.toHaveLength(0);
    expect(
      references.filter((reference) => !THIS_RELEASE.has(reference)),
    ).toStrictEqual([]);
  });
});
