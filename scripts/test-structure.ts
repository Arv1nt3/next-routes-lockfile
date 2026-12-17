import {
  CALL,
  CALLBACK,
  MEMBER,
  bindingsOf,
  boundTo,
  keyOf,
  nameOf,
  namespaces,
  rootOf,
} from "./test-bindings.ts";
import { isList, isRecord } from "../src/shared/guards.ts";
import { optionSeeds, streamCall } from "./test-arguments.ts";
import type { Binding } from "./test-bindings.ts";
import type { Node } from "./source-text.ts";
import assert from "node:assert/strict";
import { returnedKeys } from "./test-exports.ts";
import { spanOf } from "./source-text.ts";

type Predicate = (name: string) => boolean;
interface Switches {
  readonly test: readonly string[];
  readonly modifier: Predicate;
  readonly option: Predicate;
  readonly alias: Predicate;
}
interface Hit {
  readonly 0: string;
  readonly index: number;
}
type Check = (node: unknown) => boolean;

// Only the Vitest namespace owns these API members. Ordinary object methods
// with the same names are unrelated to test selection.
const apiMember = (node: unknown, namespace: Predicate): string => {
  if (!isRecord(node)) {
    return "";
  }
  const { object, property, computed } = node;
  if (isRecord(object) && namespace(nameOf(object))) {
    if (
      computed === true &&
      isRecord(property) &&
      property["type"] !== "StringLiteral"
    ) {
      return "test";
    }
    return keyOf(property);
  }
  return apiMember(object ?? node["callee"] ?? node["expression"], namespace);
};

const testNames = (
  nodes: readonly Node[],
  bindings: readonly Binding[],
  names: readonly string[],
): Check => {
  const spaces = namespaces(nodes, bindings);
  const aliases = new Set(names);
  const member = (node: unknown): string =>
    apiMember(node, (name) => spaces.has(name));
  let count = 0;
  while (count !== aliases.size) {
    count = aliases.size;
    for (const { name, value, member: key } of bindings) {
      if (
        aliases.has(rootOf(value)) ||
        aliases.has(member(value)) ||
        (key !== undefined && spaces.has(nameOf(value)) && aliases.has(key))
      ) {
        aliases.add(name);
      }
    }
  }
  return (node) => aliases.has(rootOf(node)) || aliases.has(member(node));
};

const bodies = (node: Node, bindings: readonly Binding[]): unknown[] => {
  const { callee } = node;
  const values: unknown[] = [];
  assert.ok(isRecord(callee));
  if (CALLBACK.has(callee["type"])) {
    values.push(callee["body"]);
  }
  for (const { name, value } of bindings) {
    if (
      name === nameOf(callee) &&
      isRecord(value) &&
      CALLBACK.has(value["type"])
    ) {
      values.push(value["body"]);
    }
  }
  return values;
};

const children = (node: Node, bindings: readonly Binding[]): unknown[] => {
  // Check destructured keys directly. Following a binding from a pattern
  // would treat unrelated values with the same name as test options.
  if (node["type"] === "ObjectPattern" || CALLBACK.has(node["type"])) {
    return [];
  }
  const values = Object.values(node);
  if (node["type"] === "Identifier") {
    for (const binding of bindings) {
      if (boundTo(binding, node)) {
        values.push(binding.value);
      }
    }
  }
  if (CALL.has(node["type"])) {
    values.push(...bodies(node, bindings));
  }
  return values;
};

// Follow values back to their definitions. The set prevents cycles and
// keeps a value used by several tests from being reported several times.
const optionObjects = (
  seeds: readonly unknown[],
  bindings: readonly Binding[],
): Node[] => {
  const queue = new Set(seeds);
  const objects: Node[] = [];
  for (const node of queue) {
    if (isRecord(node)) {
      if (
        node["type"] === "AssignmentExpression" ||
        node["type"] === "ObjectExpression" ||
        node["type"] === "ObjectPattern"
      ) {
        objects.push(node);
      }
      for (const child of children(node, bindings)) {
        queue.add(child);
      }
    }
  }
  return objects;
};

const hit = (text: string, node: Node): Hit => {
  const { start, end } = spanOf(node);
  return { 0: text.slice(start, end), index: start };
};

const optionKeys = (node: Node): readonly unknown[] => {
  if (node["type"] === "AssignmentExpression") {
    const { left } = node;
    assert.ok(isRecord(left));
    return [{ computed: left["computed"], key: left["property"] }];
  }
  assert.ok(isList(node["properties"]));
  return node["properties"];
};
const optionHits = (text: string, node: Node, option: Predicate): Hit[] => {
  const hits: Hit[] = [];
  const properties = optionKeys(node);
  for (const property of properties) {
    assert.ok(isRecord(property));
    const { key } = property;
    if (isRecord(key)) {
      const name =
        typeof key["value"] === "string" ? key["value"] : nameOf(key);
      if (
        option(name) ||
        (property["computed"] === true && key["type"] !== "StringLiteral")
      ) {
        hits.push(hit(text, key));
      }
    }
  }
  return hits;
};

const memberHits = (text: string, node: Node, modifier: Predicate): Hit[] => {
  if (node["computed"] === true) {
    const value = hit(text, node);
    return [{ 0: value[0].replace(/\[[\s\S]*$/u, "["), index: value.index }];
  }
  return modifier(nameOf(node["property"])) ? [hit(text, node)] : [];
};

const selfSkipOrAlias = (text: string, call: Node, alias: Predicate): Hit[] => {
  const { callee } = call;
  assert.ok(isRecord(callee));
  const identifier = callee["property"] ?? callee;
  const name = nameOf(identifier);
  assert.ok(isRecord(identifier));
  if (name === "skip" || alias(name)) {
    return [hit(text, identifier)];
  }
  return [];
};

/**
 * Finds active test controls without treating unrelated data as options.
 * @param text - Original source for precise markers.
 * @param nodes - The parser nodes, including nested expressions.
 * @param switches - Test names and controls forbidden by repository policy.
 * @returns Locations of test controls.
 */
const testControls = (
  text: string,
  nodes: readonly Node[],
  switches: Switches,
): Hit[] => {
  const bindings = bindingsOf(nodes);
  const test = testNames(nodes, bindings, switches.test);
  const hits = optionObjects(optionSeeds(nodes, test), bindings).flatMap(
    (node) => optionHits(text, node, switches.option),
  );
  hits.push(
    ...returnedKeys(nodes, bindings, switches.option).map((key) =>
      hit(text, key),
    ),
  );
  for (const node of nodes) {
    if (MEMBER.has(node["type"]) && test(node["object"])) {
      hits.push(...memberHits(text, node, switches.modifier));
    }
    if (
      CALL.has(node["type"]) &&
      !test(node) &&
      !streamCall(node, bindings, nodes)
    ) {
      hits.push(...selfSkipOrAlias(text, node, switches.alias));
    }
  }
  return hits;
};
export { testControls };
