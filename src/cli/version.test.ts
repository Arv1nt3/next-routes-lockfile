import { describe, expect, it, vi } from "vitest";
import { VERSION } from "./version.js";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Named in package.json, and in the job of CI that runs the package on it.
const OLDEST_NODE = "22.12.0";

// A reference to a release of the package (`next-routes-lockfile@0.1.0`) or
// of the action (`Arv1nt3/next-routes-lockfile@v0.1.0`, or `@v0.1.0` alone in
// code), read whole: what follows the @ up to its last letter or digit. That
// is every number of a version with its prerelease and its build, as in
// `0.1.0-rc.2+ci.5`, or a ref that is no version, such as `main`, so that a
// reference to another release or to none never passes for this one.
const REFERENCE =
  /(?:Arv1nt3\/)?next-routes-lockfile@[\w.+-]*\w|(?<=`)@v\d(?:[\w.+-]*\w)?/gu;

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
  const text = await fs.readFile(
    path.resolve(import.meta.dirname, "../..", file),
    "utf8",
  );
  return referencesIn(text);
};

describe("the version", () => {
  it("is the version of the package", async () => {
    expect.hasAssertions();

    const manifestFile = path.resolve(
      import.meta.dirname,
      "../../package.json",
    );
    const manifest: unknown = JSON.parse(
      await fs.readFile(manifestFile, "utf8"),
    );

    expect(manifest).toMatchObject({ version: VERSION });
  });

  it("is the version that the action runs", async () => {
    expect.hasAssertions();

    const actionFile = path.resolve(import.meta.dirname, "../../action.yml");

    await expect(fs.readFile(actionFile, "utf8")).resolves.toContain(
      `\n    default: next-routes-lockfile@${VERSION}\n`,
    );
  });

  it("allows the oldest Node.js that a job of CI sets up", async () => {
    expect.hasAssertions();

    const manifestFile = path.resolve(
      import.meta.dirname,
      "../../package.json",
    );
    const workflowFile = path.resolve(
      import.meta.dirname,
      "../../.github/workflows/ci.yml",
    );
    const manifest: unknown = JSON.parse(
      await fs.readFile(manifestFile, "utf8"),
    );

    expect(manifest).toMatchObject({ engines: { node: `>=${OLDEST_NODE}` } });
    await expect(fs.readFile(workflowFile, "utf8")).resolves.toContain(
      `\n          node-version: ${OLDEST_NODE}\n`,
    );
  });

  it("is the version of the action in the example of the README", async () => {
    expect.hasAssertions();

    const readmeFile = path.resolve(import.meta.dirname, "../../README.md");

    await expect(fs.readFile(readmeFile, "utf8")).resolves.toContain(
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
