import { describe, expect, it, vi } from "vitest";
import { findSuppressions } from "./suppressions.ts";

vi.setConfig({ testTimeout: 1000 });

const TEST = "src/x.test.ts";

describe("values that resemble test controls", () => {
  it.each([
    "const page = { skip: 20, take: 10 }; expect(page).toEqual({skip: 20, take: 10});",
    "expect(result).toEqual({retry: 3});",
    "const list = [{ skip: 20 }, { skip: 40 }];",
    "const settings = { retry: 3 }; request(settings);",
    "const page = { skip: 20 }; const count = page?.skip;",
    "const sample = { skip: 20 }; const alias = sample;",
    "const entry = { skip: 20 } as const;",
    'it("case", () => { expect(result).toEqual({retry: 3}); });',
    'const fn = ()=>expect(page).toEqual({retry:3}); it("case",fn);',
    'const data={ [HEADER]: "value" }; const { result }= read(data);',
    'const headers=()=>({[HEADER]: "value"}); export { headers };',
    "export function read(){const data={skip:3}; return data.skip;}",
    "const { page } = source; const opts = {[JOB]: page};",
    'it.each([{retry:2}])("case", run);',
    'it("case", { timeout: 500 }, run);',
    'const sample = "[it.skip]";',
  ])("leaves ordinary data alone in %s", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST, sample)).toStrictEqual([]);
  });
});

describe("executable modifiers and forwarded test options", () => {
  it.each([
    'it("case", { /* allow a second try */ retry: 1 }, run);',
    'it("case", { ["retry"]: 1 }, run);',
    'const page = { [it.skip("case", run) ?? "key"]: 20 };',
    'it.concurrent\n  .only("case", run);',
    'it\n  .skipIf(false)("case", run);',
    'it?.skip("case",run);',
    'const data = { retry: 3 }; it("case",{...data},run);',
    'const obj = { retry: 3 }; it("case",obj.valueOf(),run);',
    'const opts = { retry: 3 } as const; const copy=opts; it("case", copy, run);',
    'const values = [{ retry: 3 }]; it("case", values[0], run);',
    'const config={retry: 3}; test("case", {...config}, run);',
    "const config={retry: 3}; export {config};",
    'let config; config={retry: 3}; it("case", config, run);',
    'it("case", { [key]: true }, run);',
    'it("case", (()=>({retry:2}))(),run);',
    'it("case", options.call(null,{retry:2}),run);',
    'const cfg=unknown; it("case",cfg({retry:3}),run);',
    'function options(){return {retry:3}} it("case",options(),run);',
    'export default { ["retry"]: true };',
    'it("case",{["timeout"]:100, retry:2},run);',
    'const opt={retry:3}; let alias; alias=opt; it?.("case",alias,run);',
    'it("case", { ["re"+"try"]: true }, run);',
    'it.each(values)("case", { retry: 3 }, run);',
    'const local=it; local("case", {retry:3}, run);',
    'import {test as check} from "vitest"; check("case", {retry:3}, run);',
    'const options=()=>({retry:3}); it("case", options(), run);',
  ])("finds the control in %s", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST, sample)).not.toHaveLength(0);
  });
});

describe("comments in YAML", () => {
  it.each([
    "description: |\n  quoted example # prettier-ignore\n",
    "title: foo/bar//prettier-ignore.txt\n",
    "value: >-\n  # prettier-ignore\n",
    'notes: "example # prettier-ignore"\n',
    "notes: '/* prettier-ignore */'\n",
  ])("ignores data and keeps the adjacent comment in %s", (text) => {
    expect.hasAssertions();

    expect(findSuppressions("sample.yml", text)).toStrictEqual([]);
    expect(
      findSuppressions("sample.yml", `${text}# prettier-ignore`),
    ).toStrictEqual([
      {
        file: "sample.yml",
        line: text.split("\n").length,
        marker: "prettier-ignore",
      },
    ]);
  });
});
