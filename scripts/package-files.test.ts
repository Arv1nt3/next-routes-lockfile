import { describe, expect, it, vi } from "vitest";
import { reachable } from "./package-files.ts";

vi.setConfig({ testTimeout: 5000 });

describe(reachable, () => {
  it("follows cycles, re-exports, side effects and literal imports without evaluating source or examples", () => {
    expect.hasAssertions();

    const files = {
      "dir/a.js": 'export * from "../start.js"; import "./b.js";',
      "dir/b.js": 'import "node:fs"; import(pathToFileURL(file).href);',
      "lazy.js": 'throw new Error("not executed");',
      "start.js": [
        '/* import "./comment.js" */',
        'export { name } from "./dir/a.js";',
        `export const message = "import('./string.js')";`,
        'import("./lazy.js");',
      ].join("\n"),
    };

    expect(
      [...reachable(["start.js"], Object.entries(files))].toSorted(),
    ).toStrictEqual(["dir/a.js", "dir/b.js", "lazy.js", "start.js"]);
  });

  it("resolves ambient type imports without including runtime stubs", () => {
    expect.hasAssertions();

    const files = {
      "a.d.ts": 'export type { Value } from "./b.js";',
      "b.d.ts":
        'import type { Name } from "./name.js"; export type Value = Name | import("./shape.js").Shape;',
      "b.js": "export {};",
      "name.d.ts": "export type Name = string;",
      "shape.d.ts":
        'import data = require("./value.js"); export type Shape = data.Shape;',
      "value.d.ts": "export interface Shape { name: string }",
    };

    expect(
      [...reachable(["a.d.ts"], Object.entries(files))].toSorted(),
    ).toStrictEqual([
      "a.d.ts",
      "b.d.ts",
      "name.d.ts",
      "shape.d.ts",
      "value.d.ts",
    ]);
  });
});

describe("invalid package imports", () => {
  it("does not silently drop a missing declaration entry", () => {
    expect.hasAssertions();

    expect(() => reachable(["absent.d.ts"], [])).toThrow("absent.d.ts");
  });

  it.each([
    'import "../outside.js";',
    'import "/outside.js";',
    'import "third-party";',
    'export * from "./missing.js";',
    "export { broken",
    'import("./" + part);',
    "import(file.href);",
    "import(pathToFileURL(file).pathname);",
    "import(other(file).href);",
  ])("rejects an incomplete dependency graph for %s", (source) => {
    expect.hasAssertions();

    expect(() => reachable(["start.js"], [["start.js", source]])).toThrow(
      "start.js",
    );
  });
});
