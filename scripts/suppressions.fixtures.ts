/** A sample of text and what the check should report in it. */
interface Case {
  readonly marker: string;
  readonly text: string;
}

/** A sample of text in a file of the repository. */
interface Placed {
  readonly file: string;
  readonly text: string;
}

// The samples are joined from parts for the reason the patterns are: the
// files of the tests must pass the check they test.
const dashed = (words: readonly string[]): string => words.join("-");
const spaced = (words: readonly string[]): string => words.join(" ");
const dotted = (words: readonly string[]): string => words.join(".");
const joined = (words: readonly string[]): string => words.join("");

const SKIP: string = joined(["sk", "ip"]);
const ONLY = joined(["on", "ly"]);
const TODO = joined(["to", "do"]);
const FAILS = joined(["fa", "ils"]);
const RETRY = joined(["re", "try"]);
const FIT = joined(["f", "it"]);
const at = (word: string): string => `@${word}`;

const DASHED: readonly (readonly string[])[] = [
  ["oxlint", "disable"],
  ["eslint", "disable"],
  ["@ts", "ignore"],
  ["@ts", "expect", "error"],
  ["@ts", "nocheck"],
  ["prettier", "ignore"],
];
const COMMENTS: readonly Case[] = DASHED.map((words) => ({
  marker: dashed(words),
  text: `  // ${dashed(words)}-next-line`,
}));
// TypeScript reads the name of a pragma in capitals too.
const IN_CAPITALS: readonly (readonly string[])[] = [
  ["@TS", "NOCHECK"],
  ["@Ts", "NoCheck"],
  ["@TS", "IGNORE"],
  ["@ts", "Expect", "ERROR"],
];
const CAPITALS: readonly Case[] = IN_CAPITALS.map((words) => ({
  marker: dashed(words),
  text: `// ${dashed(words)}`,
}));

const SPACED: readonly (readonly string[])[] = [
  ["v8", "ignore"],
  ["c8", "ignore"],
  ["istanbul", "ignore"],
  ["node:coverage", "ignore"],
  ["node:coverage", "disable"],
  ["Stryker", "disable"],
];
const COVERAGE_COMMENTS: readonly Case[] = SPACED.map((words) => ({
  marker: spaced(words),
  text: `/* ${spaced(words)} next */`,
}));

const DOTTED: readonly (readonly string[])[] = [
  ["it", SKIP],
  ["it", ONLY],
  ["it", TODO],
  ["it", FAILS],
  ["test", "skipIf"],
  ["test", "runIf"],
  ["describe", "concurrent", ONLY],
  ["suite", SKIP],
  ["bench", ONLY],
];
const TESTS: readonly Case[] = DOTTED.map((words) => ({
  marker: dotted(words),
  text: `${dotted(words)}("does a thing", () => {});`,
}));

const ALIASES: readonly Case[] = [
  "xit",
  "xtest",
  "xdescribe",
  FIT,
  "fdescribe",
].map((name) => ({ marker: name, text: `${name} ("does a thing");` }));

const SWITCHES: readonly string[] = [SKIP, ONLY, TODO, FAILS];
// A test function followed by a bracket, whatever is inside the bracket.
const COMPUTED: readonly Case[] = [
  "it",
  "test ",
  "describe",
  "suite",
  "bench",
  dotted(["describe", "concurrent"]),
].map((name) => ({
  marker: `${name}[`,
  text: `${name}[how]("does a thing", run);`,
}));
// What a test is handed has a function that skips it.
const CALLS: readonly Case[] = [
  { marker: SKIP, text: `context.${SKIP}();` },
  { marker: SKIP, text: `${SKIP} ("not on this system");` },
];
const OPTIONS: readonly Case[] = [...SWITCHES, RETRY].flatMap((name) => [
  { marker: name, text: `it("does a thing", { ${name}: true }, run);` },
  {
    marker: `"${name}"`,
    text: `it("does a thing", { "${name}": true }, run);`,
  },
  { marker: name, text: `it("does a thing", { timeout: 2, ${name} }, run);` },
]);

/** Every way a test file can keep a test from running, on one line each. */
const IN_TEST_FILES: readonly Case[] = [
  ...TESTS,
  ...ALIASES,
  ...COMPUTED,
  ...CALLS,
  ...OPTIONS,
];

const PRETTIER = dashed(["prettier", "ignore"]);

/** Every comment that switches a check off, on one line each. */
const IN_EVERY_FILE: readonly Case[] = [
  ...COMMENTS,
  ...CAPITALS,
  ...COVERAGE_COMMENTS,
  // An address in a comment leaves it a comment.
  { marker: PRETTIER, text: `// https://example.test/ ${PRETTIER}` },
  // A comment after an address that holds two slashes in a row.
  {
    marker: PRETTIER,
    text: `const link = "https://example.test/a//b"; // ${PRETTIER}`,
  },
  { marker: PRETTIER, text: `https://example.test/a//b // ${PRETTIER}` },
  // A comment after a string that starts with an address without a scheme.
  {
    marker: PRETTIER,
    text: `const cdn = "//cdn.example.test/a"; // ${PRETTIER}`,
  },
  // A comment after an address whose query holds a slash and a star.
  {
    marker: PRETTIER,
    text: `const link = "https://example.test/?q=/*"; /* ${PRETTIER} */`,
  },
];

const ESLINT = dashed(["eslint", "disable"]);

/** Comments in the syntax of other kinds of files. */
const IN_OTHER_COMMENTS: readonly (Case & Placed)[] = [
  { file: "README.md", marker: PRETTIER, text: `<!-- ${PRETTIER} -->` },
  { file: "docs/a.html", marker: PRETTIER, text: `<!--\n${PRETTIER} -->` },
  { file: "src/a.tsx", marker: ESLINT, text: `{/* ${ESLINT}-next-line */}` },
  { file: ".github/workflows/ci.yml", marker: PRETTIER, text: `# ${PRETTIER}` },
  { file: "a.yaml", marker: PRETTIER, text: `key: 1 # ${PRETTIER}` },
];

/** Comments that keep knip from reporting an export nothing uses. */
const IN_COMMENTS_OF_CODE: readonly Case[] = [
  ...["public", "beta", "internal", "alias"].map((tag) => ({
    marker: `@${tag}`,
    text: `/** @${tag} */`,
  })),
  // Knip reads a tag wherever it stands in a comment.
  { marker: at("beta"), text: `// npm install next${at("beta")}` },
  {
    marker: at("internal"),
    text: `/** The ${at("internal")}/tools package. */`,
  },
];

/** A tag of knip in a comment, for the tests of which files can hold one. */
const TAGGED: Case = {
  marker: at("public"),
  text: `/** ${at("public")} */`,
};

/** Text of a test file that keeps every test running. */
const HARMLESS_IN_TEST_FILES: readonly string[] = [
  'it.each([1])("runs %d", () => {});',
  "const size = benefit(plan);",
  "const fit = bestFit;",
  "// prettier formats this file",
  `const ${TODO} = ["${SKIP}", "${ONLY}", "${FAILS}"];`,
  '    "client-only": "0.0.1",',
  ` * Never ${FAILS}: the app built fine.`,
  `The first build is slow, ${ONLY} the first.`,
  "npm install next@beta",
  "const skipped = total - ran;",
  `expect(result.${TODO}).toBe(1);`,
  `expect(result["${TODO}"]).toBe(1);`,
  `const checked = check.${ONLY};`,
  `const note = "a ${PRETTIER} comment keeps a line as it is";`,
];

/** Text that uses the same words as a switched-off test, outside a test. */
const HARMLESS_ELSEWHERE: readonly Placed[] = [
  { file: "src/a.ts", text: `const prose = \`\n${FAILS}, when it ran.\`;` },
  { file: "src/a.ts", text: `const prose = \`\n${ONLY}, if it ran.\`;` },
  { file: "README.md", text: `${TODO}: write the guide` },
  { file: ".github/workflows/ci.yml", text: `    ${ONLY}: true` },
  { file: ".github/workflows/ci.yml", text: `  ${SKIP}: false` },
  { file: "src/a.ts", text: `const page = { ${SKIP}: 20, take: 10 };` },
  { file: "src/a.ts", text: `const filter = { ${ONLY}: "errors" };` },
  { file: "src/a.ts", text: `const { ${TODO}, done } = lists;` },
  { file: "src/a.ts", text: `const wanted = options.${ONLY};` },
  { file: "src/a.ts", text: `const failed = summary.${FAILS};` },
  { file: "src/a.ts", text: `reader.${SKIP}(4);` },
  { file: "src/a.ts", text: `function ${SKIP}() {}` },
  { file: "src/a.ts", text: `function ${FIT}() {}` },
  { file: "src/a.ts", text: `const settings = { ${RETRY}: 3 };` },
  { file: "src/a.ts", text: 'const tools = "@internal/tools";' },
  { file: "README.md", text: "npm install @public/thing" },
  { file: "README.md", text: "Thanks to @alias" },
  { file: "package.json", text: `  "${SKIP}": true,` },
  { file: "README.md", text: `https://example.com/read.${ONLY}` },
  { file: "README.md", text: `Prettier leaves alone what ${PRETTIER} marks.` },
  { file: "README.md", text: `## Why not ${PRETTIER}` },
  { file: "README.md", text: `${spaced(["v8", "ignore"])} is refused.` },
  { file: "src/a.ts", text: `const word = "${ESLINT}";` },
  {
    file: "src/a.ts",
    text: `const link = "https://example.test/${PRETTIER}";`,
  },
  {
    file: "src/a.ts",
    text: `const asset = "https://example.test/archive//${PRETTIER}.txt";`,
  },
  {
    file: "src/a.ts",
    text: `const cdn = "//cdn.example.test/a//${PRETTIER}";`,
  },
  {
    file: "src/a.ts",
    text: `const link = "https://example.test/path?tags=/*${PRETTIER}";`,
  },
  { file: "README.md", text: `See https://example.test/a//${PRETTIER}.` },
  { file: "README.md", text: `See <file:///srv/${PRETTIER}>.` },
  { file: ".github/workflows/ci.yml", text: `      - run: echo ${PRETTIER}` },
  { file: "docs/a.yml.md", text: `# ${PRETTIER}` },
  { file: "src/a.ts", text: `/* a comment */ const word = "${ESLINT}";` },
  { file: "CONTRIBUTING.md", text: `<!-- a comment --> ${PRETTIER}` },
];

/** The paths of files that can hold a test, and of files that cannot. */
const PATHS: {
  readonly code: readonly string[];
  readonly other: readonly string[];
  readonly tests: readonly string[];
} = {
  code: ["src/a.mts", "src/a.cts", "a.js", "a.mjs", "a.cjs", "a.jsx", "a.tsx"],
  other: ["README.md", "package.json", "src/a.ts.md", "src/a.tsv"],
  tests: [
    "src/a.test.ts",
    "src/core/a.test.mts",
    "scripts/a.test.cts",
    "src/a.fixtures.ts",
    "scripts/repository.fixtures.ts",
    "integration/harness.ts",
    "integration/apps/a.json",
  ],
};

/** Paths of code that is not a test, though some of it looks like one. */
const NOT_TESTS: readonly string[] = [
  "src/a.ts",
  "scripts/check.ts",
  "src/a.test.js",
  "src/a.test.ts.md",
  "src/a.tests.ts",
  "src/atest.ts",
  "fixtures/app/a.test.ts",
  "docs/src/a.test.ts",
  "tools/integration/a.ts",
  "integration.ts",
];

export {
  HARMLESS_ELSEWHERE,
  HARMLESS_IN_TEST_FILES,
  IN_COMMENTS_OF_CODE,
  IN_EVERY_FILE,
  IN_OTHER_COMMENTS,
  IN_TEST_FILES,
  NOT_TESTS,
  PATHS,
  SKIP,
  TAGGED,
  dashed,
  dotted,
  spaced,
};
export type { Case, Placed };
