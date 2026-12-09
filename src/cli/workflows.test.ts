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

// The key of a step that names its action, first in the step or not, with
// its value quoted or not.
const USES = /^ *(?:- )?uses: *["']?(?<action>[^@\s"']+)@/u;
const DASH = /^ *- /u;
const DASH_WIDTH = 2;

// The line that starts the step a key belongs to: the key's own line when it
// has the dash, else the nearest line above whose dash stands just left of
// the key.
const stepStartOf = (lines: readonly string[], index: number): number => {
  const line = lines[index] ?? "";
  if (DASH.test(line)) {
    return index;
  }
  const dash = indentOf(line) - DASH_WIDTH;
  return lines.findLastIndex(
    (other, above) =>
      above < index && DASH.test(other) && indentOf(other) === dash,
  );
};

/**
 * The steps of a workflow that use an action, at any version.
 * @param workflow - The text of the workflow.
 * @param action - The action, such as `actions/setup-node`.
 * @returns Each step that uses it.
 */
const stepsUsing = (workflow: string, action: string): Step[] => {
  const lines = workflow.split("\n");
  return lines.flatMap((line, index) =>
    USES.exec(line)?.groups?.["action"] === action
      ? [stepAt(lines, stepStartOf(lines, index))]
      : [],
  );
};

// A key of a step, after the dash that starts the step or not.
const KEY = /^(?<lead> *(?:- )?)(?<key>[\w-]+):/u;

// The lines that a key of a step holds: those below it that are indented
// deeper than the key.
const blockOf = (step: Step, key: string): string => {
  const lines = step.text.split("\n");
  const start = lines.findIndex(
    (line) => KEY.exec(line)?.groups?.["key"] === key,
  );
  const column = KEY.exec(lines[start] ?? "")?.groups?.["lead"]?.length ?? 0;
  const end = lines.findIndex(
    (line, index) =>
      index > start && line.trim() !== "" && indentOf(line) <= column,
  );
  return start === NOT_FOUND
    ? ""
    : lines
        .slice(start + NEXT_LINE, end === NOT_FOUND ? undefined : end)
        .join("\n");
};

const SETUP_NODE = "actions/setup-node";
const SETUP_NODE_MENTION = /actions\/setup-node@/gu;

// Every place a workflow names the action with a version, so that a step
// written in a form the search does not know is noticed.
const mentionsOf = (workflow: string): number =>
  workflow.match(SETUP_NODE_MENTION)?.length ?? 0;

// The keys of a block are its lines indented as far as its first line. A
// line indented deeper is part of the value of a key above it, such as a
// block of text, and sets nothing.
const keysOf = (block: string): string[] => {
  const lines = block.split("\n").filter((line) => line.trim() !== "");
  const column = indentOf(lines[0] ?? "");
  return lines.filter((line) => indentOf(line) === column);
};

// Left on, setup-node asks the npm that comes with Node.js for its cache
// folder, and that npm fails here: package.json allows only the npm it names.
// The action reads its inputs under `with`, not under `env`.
const CACHE_OFF = /^ +package-manager-cache: (?:false|"false"|'false')$/u;
const leavesCacheOff = (step: Step): boolean =>
  keysOf(blockOf(step, "with")).some((line) => CACHE_OFF.test(line));

// Steps that use setup-node: one names the action first, one its name, one
// quotes it.
const USES_FIRST = [
  "      - uses: actions/setup-node@abc # v7",
  "        with:",
  "          node-version: 26",
];
const NAME_FIRST = [
  "      - name: Set up Node.js",
  "        uses: actions/setup-node@abc # v7",
];
const QUOTED = ["      - uses: 'actions/setup-node@abc'"];
const SETUP_WORKFLOW = [
  "    steps:",
  ...USES_FIRST,
  ...NAME_FIRST,
  "      - uses: actions/checkout@abc # v7",
  ...QUOTED,
  "      - run: npm ci",
].join("\n");
const USES_FIRST_LINE = 2;
const NAME_FIRST_LINE = 5;
const QUOTED_LINE = 8;

describe("the steps of a workflow that use an action", () => {
  it("are found whichever key comes first in the step, quoted or not", () => {
    expect.hasAssertions();

    expect(stepsUsing(SETUP_WORKFLOW, SETUP_NODE)).toStrictEqual([
      { line: USES_FIRST_LINE, text: USES_FIRST.join("\n") },
      { line: NAME_FIRST_LINE, text: NAME_FIRST.join("\n") },
      { line: QUOTED_LINE, text: QUOTED.join("\n") },
    ]);
  });
});

/** A setup-node step, and whether it leaves the cache off. */
interface CacheCase {
  readonly off: boolean;
  readonly step: Step;
}

const FIRST_LINE = 1;
const stepOf = (...lines: readonly string[]): Step => ({
  line: FIRST_LINE,
  text: ["      - uses: actions/setup-node@abc", ...lines].join("\n"),
});

describe("a setup-node step", () => {
  it.each<CacheCase>([
    {
      off: true,
      step: stepOf("        with:", "          package-manager-cache: false"),
    },
    {
      off: true,
      step: stepOf("        with:", "          package-manager-cache: 'false'"),
    },
    {
      off: true,
      step: stepOf(
        "        with:",
        "          node-version: 26",
        "          package-manager-cache: false",
      ),
    },
    {
      off: false,
      step: stepOf("        with:", "          package-manager-cache: true"),
    },
    {
      off: false,
      step: stepOf(
        "        with:",
        "          cache-dependency-path: |",
        "            package-manager-cache: false",
      ),
    },
    {
      off: false,
      step: stepOf("        env:", "          package-manager-cache: false"),
    },
    {
      off: false,
      step: stepOf(
        "        with:",
        "          node-version: 26",
        "        env:",
        "          package-manager-cache: false",
      ),
    },
    { off: false, step: stepOf() },
  ])("leaves the cache off: $off, in $step.text", ({ off, step }) => {
    expect.hasAssertions();

    expect(leavesCacheOff(step)).toBe(off);
  });
});

describe("the setup-node steps of the workflows", () => {
  it.each([CI, RELEASE])(
    "leave the cache of the package manager off in %s",
    async (file) => {
      expect.hasAssertions();

      const workflow = await readFile(file);
      const found = stepsUsing(workflow, SETUP_NODE);

      expect(found).not.toHaveLength(0);
      expect(found).toHaveLength(mentionsOf(workflow));
      expect(
        found.filter((step) => !leavesCacheOff(step)).map((step) => step.line),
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
