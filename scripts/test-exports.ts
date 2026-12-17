import { CALLBACK, keyOf, nameOf } from "./test-bindings.ts";
import { isList, isRecord } from "../src/shared/guards.ts";
import type { Binding } from "./test-bindings.ts";
import type { Node } from "./source-text.ts";
import assert from "node:assert/strict";

const EXPORT: ReadonlySet<unknown> = new Set([
  "ExportNamedDeclaration",
  "ExportDefaultDeclaration",
]);

const functionOf = (node: unknown): node is Node =>
  isRecord(node) && CALLBACK.has(node["type"]);

const identifiers = (items: unknown, key: string): string[] => {
  if (!isList(items)) {
    return [];
  }
  return items.map((item) => {
    assert.ok(isRecord(item));
    return nameOf(item[key]);
  });
};
const namesOf = (node: Node): string[] => {
  const { declaration, specifiers } = node;
  return [
    nameOf(declaration),
    ...identifiers(
      isRecord(declaration) ? declaration["declarations"] : undefined,
      "id",
    ),
    ...identifiers(specifiers, "local"),
  ];
};

const exported = (
  nodes: readonly Node[],
  bindings: readonly Binding[],
): Node[] => {
  const values = new Set<Node>();
  for (const node of nodes.filter((item) => EXPORT.has(item["type"]))) {
    const { declaration } = node;
    if (functionOf(declaration)) {
      values.add(declaration);
    }
    const names = namesOf(node);
    for (const binding of bindings) {
      if (names.includes(binding.name) && functionOf(binding.value)) {
        values.add(binding.value);
      }
    }
  }
  return [...values];
};

const returned = (value: unknown): unknown[] => {
  if (!isRecord(value) || CALLBACK.has(value["type"])) {
    return [];
  }
  if (value["type"] === "ReturnStatement") {
    return [value["argument"]];
  }
  return Object.values(value).flatMap((child) => returned(child));
};

const keys = (value: unknown, option: (name: string) => boolean): Node[] => {
  const found: Node[] = [];
  if (isRecord(value) && value["type"] === "ObjectExpression") {
    assert.ok(isList(value["properties"]));
    for (const property of value["properties"]) {
      assert.ok(isRecord(property));
      const { key } = property;
      if (isRecord(key) && option(keyOf(key))) {
        found.push(key);
      }
    }
  }
  return found;
};

const spreads = (value: Node): unknown[] => {
  const children: unknown[] = [];
  assert.ok(isList(value["properties"]));
  for (const item of value["properties"]) {
    assert.ok(isRecord(item));
    if (item["type"] === "SpreadElement") {
      children.push(item["argument"]);
    }
  }
  return children;
};

// A helper may return a local options variable, or spread it into
// a new object. Only the return values cross the module boundary.
const related = (value: unknown, bindings: readonly Binding[]): unknown[] => {
  if (!isRecord(value)) {
    return [];
  }
  if (value["type"] === "Identifier") {
    return bindings
      .filter((binding) => binding.name === value["name"])
      .map((binding) => binding.value);
  }
  return value["type"] === "ObjectExpression" ? spreads(value) : [];
};

/**
 * Checks the literal options returned by exported helpers, without treating
 * the helper's local data as test registration options.
 * @param nodes - Syntax nodes.
 * @param bindings - Local declarations.
 * @param option - Test modifier policy.
 * @returns Exported keys that can switch off a test.
 */
const returnedKeys = (
  nodes: readonly Node[],
  bindings: readonly Binding[],
  option: (name: string) => boolean,
): Node[] => {
  const values: unknown[] = [];
  for (const { body } of exported(nodes, bindings)) {
    values.push(body, ...returned(body));
  }
  const linked = new Set(values);
  for (const value of linked) {
    for (const child of related(value, bindings)) {
      linked.add(child);
    }
  }
  return [...linked].flatMap((value) => keys(value, option));
};
export { returnedKeys };
