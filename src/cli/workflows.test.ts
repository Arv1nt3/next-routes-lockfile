import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

/** One step of a workflow, as the lines it is written in. */
interface Step {
  /** The number of its first line, counted from 1. */
  readonly line: number;
  readonly text: string;
}

/** A workflow, and how many steps of it use an action. */
interface Uses {
  readonly file: string;
  readonly steps: number;
}

const ROOT = path.resolve(import.meta.dirname, "../..");
const CI = ".github/workflows/ci.yml";
const RELEASE = ".github/workflows/release.yml";

const NOT_FOUND = -1;
const NEXT_LINE = 1;

const readFile = async (file: string): Promise<string> => {
  const text = await fs.readFile(path.join(ROOT, file), "utf8");
  return text;
};

const LEADING_SPACE = /^ */u;
const indentOf = (line: string): number =>
  LEADING_SPACE.exec(line)?.[0].length ?? 0;

// A step goes on until the first line that is not indented deeper than the
// dash that starts it.
const stepAt = (lines: readonly string[], start: number): Step => {
  const dash = indentOf(lines[start] ?? "");
  const end = lines.findIndex(
    (line, index) =>
      index > start && line.trim() !== "" && indentOf(line) <= dash,
  );
  return {
    line: start + NEXT_LINE,
    text: lines.slice(start, end === NOT_FOUND ? lines.length : end).join("\n"),
  };
};

/**
 * The steps of a workflow that use an action, at any version.
 * @param workflow - The text of the workflow.
 * @param action - The action, such as `actions/setup-node`.
 * @returns Each step that uses it.
 */
const stepsUsing = (workflow: string, action: string): Step[] => {
  const lines = workflow.split("\n");
  const marker = `- uses: ${action}@`;
  return lines.flatMap((line, index) =>
    line.trimStart().startsWith(marker) ? [stepAt(lines, index)] : [],
  );
};

// Left on, setup-node asks the npm that comes with Node.js for its cache
// folder, and that npm fails here: package.json allows only the npm it names.
const CACHE_OFF = /^ +package-manager-cache: false$/mu;

describe("the setup-node steps of the workflows", () => {
  it.each<Uses>([
    { file: CI, steps: 6 },
    { file: RELEASE, steps: 3 },
  ])(
    "leave the cache of the package manager off in $file",
    async ({ file, steps }) => {
      expect.hasAssertions();

      const found = stepsUsing(await readFile(file), "actions/setup-node");

      expect(found).toHaveLength(steps);
      expect(
        found
          .filter((step) => !CACHE_OFF.test(step.text))
          .map((step) => step.line),
      ).toStrictEqual([]);
    },
  );
});

// Read from the env block at the top of a workflow.
const NPM_PIN = /^ {2}NPM_VERSION: (?<version>\S+)$/mu;
const SEMVER = /^\d+\.\d+\.\d+$/u;

const pinnedNpm = (workflow: string): string =>
  NPM_PIN.exec(workflow)?.groups?.["version"] ?? "";

describe("the npm version", () => {
  it("is the same in package.json, both workflows and CONTRIBUTING", async () => {
    expect.hasAssertions();

    const [manifest, ci, release, contributing] = await Promise.all([
      readFile("package.json"),
      readFile(CI),
      readFile(RELEASE),
      readFile("CONTRIBUTING.md"),
    ]);
    const version = pinnedNpm(ci);

    expect(version).toMatch(SEMVER);
    expect(pinnedNpm(release)).toBe(version);
    expect(JSON.parse(manifest)).toMatchObject({
      devEngines: { packageManager: { name: "npm", version } },
      packageManager: `npm@${version}`,
    });
    expect(contributing).toContain(`\nnpm install --global npm@${version}\n`);
  });
});
