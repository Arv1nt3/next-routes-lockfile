import { describe, expect, it, vi } from "vitest";
import { VERSION } from "./version.js";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Named in package.json, and in the job of CI that runs the package on it.
const OLDEST_NODE = "22.12.0";

// A released version of the package (`next-routes-lockfile@0.1.0`) or of the
// action (`Arv1nt3/next-routes-lockfile@v0.1.0`, or `@v0.1.0` alone), read
// whole: with every number and with a suffix such as `-rc.1`, so that a
// reference to another release never passes for this one.
const MENTION =
  /(?:next-routes-lockfile@v?|`@v)(?<version>\d+(?:\.\d+)*(?:[-+][\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?)/gu;

/** What the test needs of a reference it found. */
interface Mention {
  readonly groups?: Readonly<Record<string, string>> | undefined;
}

const versionsIn = (text: string): string[] =>
  Array.from(
    text.matchAll(MENTION),
    (mention: Mention) => mention.groups?.["version"] ?? "",
  );

const versionsNamedIn = async (file: string): Promise<string[]> => {
  const text = await fs.readFile(
    path.resolve(import.meta.dirname, "../..", file),
    "utf8",
  );
  return versionsIn(text);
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
    ["uses: Arv1nt3/next-routes-lockfile@v0.1.0-rc.1", "0.1.0-rc.1"],
    ["npx next-routes-lockfile@0.1.0+build.7 check", "0.1.0+build.7"],
    ["npx next-routes-lockfile@0.1.0.1 check", "0.1.0.1"],
    ["the moving tag `@v1`", "1"],
    ["Run next-routes-lockfile@0.1.0.", "0.1.0"],
  ])("in %s names %s", (text, version) => {
    expect.hasAssertions();

    expect(versionsIn(text)).toStrictEqual([version]);
  });
});

describe("the versions that the README and the action name", () => {
  it("are all the version of the package", async () => {
    expect.hasAssertions();

    const named = await Promise.all([
      versionsNamedIn("README.md"),
      versionsNamedIn("action.yml"),
    ]);

    expect(new Set(named.flat())).toStrictEqual(new Set([VERSION]));
  });
});
