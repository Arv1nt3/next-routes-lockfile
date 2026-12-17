import { blocksOf, proseOf } from "../shared/markdown.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import {
  readRepositoryFile,
  readYamlFile,
  stepsOf,
  usesIn,
} from "./workflow-files.fixtures.js";
import { VERSION } from "./version.js";
import { isMapping } from "../shared/guards.js";
import { parse } from "yaml";

vi.setConfig({ testTimeout: 5000 });

// A reference to a release of the package (`next-routes-lockfile@0.1.0`) or
// of the action (`Arv1nt3/next-routes-lockfile@v0.1.0`, or `@v0.1.0` alone in
// code), read whole: what follows the @ up to a space, a quote or a bracket,
// less the punctuation that ends a sentence. That is every number of a
// version with its prerelease and its build, as in `0.1.0-rc.2+ci.5`, a
// range of npm such as `^0.1.0`, or a ref that is no version, such as `main`
// or `v0.1.0/preview`, so that a reference to another release or to none
// never passes for this one.
const REFERENCE =
  /(?:Arv1nt3\/)?next-routes-lockfile@[^\s"'`()<>[\]]*(?<![!,.:;?])|(?<=`)@v\d[^\s`]*/giu;

// The same in a block of code, where no sentence ends: a mark such as `!`
// after the version is part of the ref, as npm and GitHub read it.
const CODE_REFERENCE = /(?:Arv1nt3\/)?next-routes-lockfile@[^\s"'`()<>[\]]*/giu;

// The names a block of YAML goes by.
const YAML: ReadonlySet<string> = new Set(["yaml", "yml"]);

// The action as a step names it, however the owner is spelled: GitHub reads
// names in any case, and a folder of the repository is an action too.
const ACTION_USE = /^arv1nt3\/next-routes-lockfile(?:[/@]|$)/iu;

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

const codeReferencesIn = (code: string): string[] =>
  Array.from(code.matchAll(CODE_REFERENCE), (reference: Found) => reference[0]);

// The references in the prose of a Markdown file, then those in its code.
const referencesInMarkdown = (markdown: string): string[] => [
  ...referencesIn(proseOf(markdown)),
  ...blocksOf(markdown).flatMap((block) => codeReferencesIn(block.code)),
];

// Every use of the action in the blocks of YAML of a Markdown file, as
// GitHub reads the value.
const actionUsesIn = (markdown: string): string[] =>
  blocksOf(markdown)
    .filter((block) => YAML.has(block.language))
    .flatMap((block) => usesIn(parse(block.code)))
    .filter((uses) => ACTION_USE.test(uses));

const readManifest = async (): Promise<unknown> => {
  const text = await readRepositoryFile("package.json");
  return JSON.parse(text);
};

const workflowUsesIn = (markdown: string): string[] =>
  blocksOf(markdown)
    .filter((block) => YAML.has(block.language))
    .flatMap((block) => {
      const value: unknown = parse(block.code);
      return isMapping(value) && "jobs" in value
        ? stepsOf(value)
            .flatMap((step) => usesIn(step))
            .filter((uses) => ACTION_USE.test(uses))
        : [];
    });

const ACTION_REF = `Arv1nt3/next-routes-lockfile@v${VERSION}`;

describe("release references in fenced workflow examples", () => {
  it.each(["", "'", '"'])("reads a step with a %s quote", (quote) => {
    expect.hasAssertions();

    const document = [
      "```yaml",
      "jobs:",
      "  routes:",
      "    steps:",
      `      - uses: ${quote}${ACTION_REF}${quote}`,
      "```",
    ].join("\n");

    expect(workflowUsesIn(document)).toStrictEqual([ACTION_REF]);
  });

  it.each([" ", "  ", "   "])(
    "reads a second indented block after a longer closing fence (%j)",
    (indent) => {
      expect.hasAssertions();

      const moved = "Arv1nt3/Next-Routes-Lockfile@main";
      const document = [
        "```yaml",
        `- uses: ${ACTION_REF}`,
        "```` ",
        "Some prose.",
        `${indent}~~~ YAML title=test`,
        `${indent}- uses: "${moved}"`,
        `${indent}~~~~`,
      ].join("\n");

      expect(actionUsesIn(document)).toStrictEqual([ACTION_REF, moved]);
      expect(referencesInMarkdown(document)).toContain(moved);
    },
  );

  it("counts no full workflow for a snippet on its own", () => {
    expect.hasAssertions();

    expect(
      workflowUsesIn(["```yaml", `- uses: ${ACTION_REF}`, "```"].join("\n")),
    ).toStrictEqual([]);
  });
});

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

  it("is the version of the action in the example of the README", async () => {
    expect.hasAssertions();

    expect(workflowUsesIn(await readRepositoryFile("README.md"))).toContain(
      ACTION_REF,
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

// Prose, a block of YAML, a block of shell with tildes and a block that no
// line closes. A mark after a version ends a sentence only in the prose.
const MARKDOWN = [
  "Run next-routes-lockfile@0.1.0.",
  "",
  "```yaml",
  "- uses: Arv1nt3/next-routes-lockfile@v0.1.0!",
  "- uses: arv1nt3/next-routes-lockfile@main",
  "- uses: actions/checkout@v7",
  "```",
  "",
  "~~~sh",
  "npx next-routes-lockfile@0.1.0. check",
  "~~~",
  "````",
  "npx next-routes-lockfile@0.1.0?",
].join("\n");

describe("a reference to a release in Markdown", () => {
  it("ends at a mark in prose, and takes it whole in code", () => {
    expect.hasAssertions();

    expect(referencesInMarkdown(MARKDOWN)).toStrictEqual([
      "next-routes-lockfile@0.1.0",
      "Arv1nt3/next-routes-lockfile@v0.1.0!",
      "arv1nt3/next-routes-lockfile@main",
      "next-routes-lockfile@0.1.0.",
      "next-routes-lockfile@0.1.0?",
    ]);
  });

  it("is read in YAML as GitHub reads the value of uses", () => {
    expect.hasAssertions();

    expect(actionUsesIn(MARKDOWN)).toStrictEqual([
      "Arv1nt3/next-routes-lockfile@v0.1.0!",
      "arv1nt3/next-routes-lockfile@main",
    ]);
  });
});

describe("the references to a release in the README and the action", () => {
  it("all name this release", async () => {
    expect.hasAssertions();

    const [readme, action] = await Promise.all([
      readRepositoryFile("README.md"),
      readRepositoryFile("action.yml"),
    ]);
    const references = [
      ...referencesInMarkdown(readme),
      ...referencesIn(action),
    ];

    expect(references).not.toHaveLength(0);
    expect(
      references.filter((reference) => !THIS_RELEASE.has(reference)),
    ).toStrictEqual([]);
  });

  it("name it in every use of the action in the examples", async () => {
    expect.hasAssertions();

    const uses = actionUsesIn(await readRepositoryFile("README.md"));

    expect(uses).not.toHaveLength(0);
    expect(
      uses.filter((use) => use !== `Arv1nt3/next-routes-lockfile@v${VERSION}`),
    ).toStrictEqual([]);
  });
});
