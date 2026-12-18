import { describe, expect, it, vi } from "vitest";
import {
  inputsOf,
  mappingOf,
  readRepositoryFile,
  readYamlFile,
  stepsOf,
  usesIn,
} from "./workflow-files.fixtures.js";
import type { Mapping } from "./workflow-files.fixtures.js";
import assert from "node:assert/strict";
import { parse } from "yaml";

vi.setConfig({ testTimeout: 5000 });

const CI = ".github/workflows/ci.yml";
const FULL = ".github/workflows/full.yml";
const RELEASE = ".github/workflows/release.yml";
const PACK = ".github/workflows/pack.yml";
const VERIFY = ".github/workflows/verify.yml";
const ACTION = ".github/workflows/action.yml";
const NODE_JOBS = [CI, FULL, RELEASE, PACK, VERIFY, ACTION];
const SETUP_NODE = "actions/setup-node";

const usesAction = (step: Mapping, action: string): boolean => {
  const { uses } = step;
  return (
    typeof uses === "string" && uses.toLowerCase().startsWith(`${action}@`)
  );
};

// Every use of the action in a workflow, wherever it stands, so that a step
// that the search does not read as one is noticed.
const mentionsOf = (workflow: Mapping): number =>
  usesIn(workflow).filter((uses) =>
    uses.toLowerCase().startsWith(`${SETUP_NODE}@`),
  ).length;

// Left on, setup-node asks the npm that comes with Node.js for its cache
// folder, and that npm fails here: package.json allows only the npm it names.
// The action reads its inputs under `with`, where YAML's false and the text
// "false" are the same to it.
const CACHE_OFF: ReadonlySet<unknown> = new Set([false, "false"]);
const leavesCacheOff = (step: Mapping): boolean =>
  CACHE_OFF.has(inputsOf(step)["package-manager-cache"]);

const sampleOf = (lines: readonly string[]): Mapping =>
  mappingOf(parse(lines.join("\n")), "The sample");

// A workflow with a job that calls another workflow, and steps that use
// setup-node: one names the action first, one its name, one quotes it. The
// names of the last two steps hold text that looks like a use of the action,
// and the env of the workflow names it where no step uses it.
const SETUP_WORKFLOW = sampleOf([
  "env:",
  "  SETUP: actions/setup-node@abc",
  "jobs:",
  "  called:",
  "    uses: ./.github/workflows/ci.yml",
  "  build:",
  "    steps:",
  "      - uses: actions/setup-node@abc # v7",
  "        with:",
  "          node-version: 26",
  "      - name: Set up Node.js",
  "        uses: actions/setup-node@abc # v7",
  "      - uses: actions/checkout@abc # v7",
  "      - uses: 'actions/setup-node@def'",
  "      - name: |",
  "          uses: actions/setup-node@abc",
  "        run: npm ci",
  "      - name: actions/setup-node@abc for the oldest runtime",
  "        run: node --version",
]);
// The three steps that use it.
const SAMPLE_USES = 3;
// A job whose one step is written under a key that is not `steps`.
const MISPLACED_STEP = sampleOf([
  "jobs:",
  "  build:",
  "    step:",
  "      - uses: actions/setup-node@abc",
]);
const MISPLACED_USES = 1;

describe("how workflow steps identify setup-node", () => {
  it("includes mixed-case action names and ignores unrelated inputs", () => {
    expect.hasAssertions();

    const workflow = sampleOf([
      "env:",
      "  uses: actions/setup-node@decoy",
      "on:",
      "  workflow_dispatch:",
      "    inputs:",
      "      uses: actions/setup-node@another-decoy",
      "jobs:",
      "  build:",
      "    steps:",
      "      - uses: actions/setup-node@abc",
      "        with:",
      "          uses: actions/setup-node@another-decoy",
      "          package-manager-cache: false",
      "      - uses: Actions/setup-node@def",
    ]);
    const setup = stepsOf(workflow).filter((step) =>
      usesAction(step, SETUP_NODE),
    );

    expect(usesIn("run: npm ci")).toStrictEqual([]);
    expect(mentionsOf(workflow)).toBe(setup.length);
    expect(setup.map((step) => leavesCacheOff(step))).toStrictEqual([
      true,
      false,
    ]);
  });
});

describe("the steps of a workflow that use an action", () => {
  it("are found whichever key comes first in the step, quoted or not", () => {
    expect.hasAssertions();

    expect(
      stepsOf(SETUP_WORKFLOW).filter((step) => usesAction(step, SETUP_NODE)),
    ).toStrictEqual([
      { uses: "actions/setup-node@abc", with: { "node-version": 26 } },
      { name: "Set up Node.js", uses: "actions/setup-node@abc" },
      { uses: "actions/setup-node@def" },
    ]);
  });

  it("are as many as the uses of it, whatever a name or a value says", () => {
    expect.hasAssertions();

    expect(mentionsOf(SETUP_WORKFLOW)).toBe(SAMPLE_USES);
  });

  it("are fewer than the uses of it when one stands where no step is read", () => {
    expect.hasAssertions();

    expect(stepsOf(MISPLACED_STEP)).toStrictEqual([]);
    expect(mentionsOf(MISPLACED_STEP)).toBe(MISPLACED_USES);
  });
});

/** The keys of a setup-node step, and whether it leaves the cache off. */
interface CacheCase {
  readonly keys: readonly string[];
  readonly off: boolean;
}

const CACHE_CASES: readonly CacheCase[] = [
  { keys: ["with:", "  package-manager-cache: false"], off: true },
  { keys: ["with:", "  package-manager-cache: 'false'"], off: true },
  {
    keys: ["with:", "  node-version: 26", "  package-manager-cache: false"],
    off: true,
  },
  { keys: ["with:", "  package-manager-cache: true"], off: false },
  {
    keys: [
      "with:",
      "  cache-dependency-path: |",
      "    package-manager-cache: false",
    ],
    off: false,
  },
  { keys: ["env:", "  package-manager-cache: false"], off: false },
  {
    keys: [
      "with:",
      "  node-version: 26",
      "env:",
      "  package-manager-cache: false",
    ],
    off: false,
  },
  {
    keys: [
      "name: |",
      "  with:",
      "    package-manager-cache: false",
      "with:",
      "  node-version: 26",
    ],
    off: false,
  },
  { keys: [], off: false },
];

describe("a setup-node step", () => {
  it.each(CACHE_CASES)(
    "leaves the cache off: $off, with the keys $keys",
    ({ keys, off }) => {
      expect.hasAssertions();

      const step = sampleOf(["uses: actions/setup-node@abc", ...keys]);

      expect(leavesCacheOff(step)).toBe(off);
    },
  );
});

describe("the setup-node steps of the workflows", () => {
  it.each(NODE_JOBS)(
    "leave the cache of the package manager off in %s",
    async (file) => {
      expect.hasAssertions();

      const workflow = await readYamlFile(file);
      const found = stepsOf(workflow).filter((step) =>
        usesAction(step, SETUP_NODE),
      );

      expect(found).not.toHaveLength(0);
      expect(found).toHaveLength(mentionsOf(workflow));
      expect(found.filter((step) => !leavesCacheOff(step))).toStrictEqual([]);
    },
  );
});

const SEMVER = /^\d+\.\d+\.\d+$/u;

// Read from the env block at the top of a workflow.
const pinnedNpm = (workflow: Mapping): string => {
  const version = mappingOf(workflow["env"], "env")["NPM_VERSION"];
  assert.ok(typeof version === "string", "NPM_VERSION is not a text.");
  return version;
};

describe("the npm version", () => {
  it("is read from the env of the workflow, not from text like it", () => {
    expect.hasAssertions();

    const workflow = sampleOf([
      "run-name: |",
      "  NPM_VERSION: 12.2.3",
      "env:",
      "  NPM_VERSION: 99.0.0",
    ]);

    expect(pinnedNpm(workflow)).toBe("99.0.0");
  });

  it.each(NODE_JOBS)(
    "is the same in package.json, %s and CONTRIBUTING",
    async (file) => {
      expect.hasAssertions();

      const [manifest, ci, contributing] = await Promise.all([
        readRepositoryFile("package.json"),
        readYamlFile(file),
        readRepositoryFile("CONTRIBUTING.md"),
      ]);
      const version = pinnedNpm(ci);

      expect(version).toMatch(SEMVER);
      expect(JSON.parse(manifest)).toMatchObject({
        devEngines: { packageManager: { name: "npm", version } },
        packageManager: `npm@${version}`,
      });
      expect(contributing).toContain(`\nnpm install --global npm@${version}\n`);
    },
  );
});
