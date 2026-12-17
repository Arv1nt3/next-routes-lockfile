import { SKIP, dashed, dotted } from "./suppressions.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import { findSuppressions } from "./suppressions.ts";

vi.setConfig({ testTimeout: 1000 });

const TEST_FILE = "src/demo.test.ts";
const MARKER = dashed(["prettier", "ignore"]);
const HINT = dotted(["it", SKIP]);
const TAG = ["@", "public"].join("");
const RETRY = ["re", "try"].join("");

describe("data and test options", () => {
  it.each([
    `const page = { ${SKIP}: 20, take: 10 };`,
    `const data = { ...base, ${SKIP}: 1 };`,
    `const settings = { ${RETRY}: 3 };`,
    `const hint = "${HINT}";`,
    'const index = "it[0]";',
    `const example = "/** ${TAG} */";`,
    `const hint = \`${HINT}\`;`,
    `const page = { ${SKIP}: 20, take: 10 }; expect(page.${SKIP}).toBe(20);`,
    `const path = "folder//${MARKER}.txt";`,
    `const sample = "/* ${MARKER} */";`,
    `// ${HINT} is an example.`,
  ])(
    "ignores literal data in %s, then catches an actual trailing directive",
    (sample) => {
      expect.hasAssertions();

      expect(findSuppressions(TEST_FILE, sample)).toStrictEqual([]);
      expect(
        findSuppressions(
          TEST_FILE,
          `${sample}\nconst end="end"// ${MARKER}`,
        ).map((hit) => hit.marker),
      ).toStrictEqual([MARKER]);
    },
  );

  it("keeps checking options referenced by a test", () => {
    expect.hasAssertions();

    const text = `const opts = { ${RETRY}: 3 }; it("case", opts, run);`;

    expect(
      findSuppressions(TEST_FILE, text).map((hit) => hit.marker),
    ).toStrictEqual([RETRY]);
  });
});

describe("nested data", () => {
  it("keeps checking inline tests in unrelated data objects", () => {
    expect.hasAssertions();

    const text = `const page = { ${SKIP}: 20, test: ${HINT}("case", run) };`;

    expect(
      findSuppressions(TEST_FILE, text).map((hit) => hit.marker),
    ).toStrictEqual([HINT]);
  });

  it("keeps checking exported options and template expressions", () => {
    expect.hasAssertions();

    const text = `export const opts = { ${RETRY}: 3 };\nconst hint = \`\${${HINT}("case", run)}\`;`;

    expect(
      findSuppressions(TEST_FILE, text).map((hit) => hit.marker),
    ).toStrictEqual([RETRY, HINT]);
  });

  it("ignores marker text inside quoted YAML values", () => {
    expect.hasAssertions();

    const text = `one: "example # ${MARKER}"\ntwo: '/* ${MARKER} */' # ${MARKER}`;

    expect(findSuppressions("a.yml", text)).toStrictEqual([
      { file: "a.yml", line: 2, marker: MARKER },
    ]);
  });

  it("distinguishes a quoted URL fragment from a YAML comment", () => {
    expect.hasAssertions();

    const text = `url: "https://example.test/a#${MARKER}" # ${MARKER}`;

    expect(
      findSuppressions("a.yml", text).map((hit) => hit.marker),
    ).toStrictEqual([MARKER]);
  });
});
