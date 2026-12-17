import { isList, isRecord } from "../src/shared/guards.ts";
import type { Node } from "./source-text.ts";
import assert from "node:assert/strict";
import { spanOf } from "./source-text.ts";

/** A value linked to a local name by a declaration, assignment or argument. */
interface Binding {
  readonly name: string;
  readonly value: unknown;
  readonly member?: string;
  readonly scope?: Node;
}

const MEMBER: ReadonlySet<unknown> = new Set([
  "MemberExpression",
  "OptionalMemberExpression",
]);
const CALL: ReadonlySet<unknown> = new Set([
  "CallExpression",
  "OptionalCallExpression",
]);
const CALLBACK: ReadonlySet<unknown> = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);

const nameOf = (node: unknown): string =>
  isRecord(node) && typeof node["name"] === "string" ? node["name"] : "";

const keyOf = (node: unknown): string =>
  isRecord(node) && typeof node["value"] === "string"
    ? node["value"]
    : nameOf(node);

const rootOf = (node: unknown): string => {
  if (!isRecord(node)) {
    return "";
  }
  return (
    nameOf(node) ||
    rootOf(node["object"] ?? node["callee"] ?? node["expression"])
  );
};

const listOf = (node: unknown): readonly unknown[] => {
  assert.ok(isList(node));
  return node;
};

const field = (value: unknown, key: string): unknown => {
  if (isRecord(value) && value["type"] === "ObjectExpression") {
    for (const property of listOf(value["properties"])) {
      assert.ok(isRecord(property));
      if (keyOf(property["key"]) === key) {
        return property["value"];
      }
    }
  }
  return value;
};

type Bind = (pattern: unknown, value: unknown) => Binding[];

const objectKeys = (node: unknown, value: unknown, bind: Bind): Binding[] => {
  assert.ok(isRecord(node));
  const member = keyOf(node["key"]);
  const children = bind(
    node["value"] ?? node["argument"],
    field(value, member),
  );
  return children.map(({ name, value: child }) => ({
    member,
    name,
    value: child,
  }));
};

const single = (pattern: Node, value: unknown, bind: Bind): Binding[] => {
  if (pattern["type"] === "AssignmentPattern") {
    return [
      ...bind(pattern["left"], value),
      ...bind(pattern["left"], pattern["right"]),
    ];
  }
  if (pattern["type"] === "RestElement") {
    return bind(pattern["argument"], value);
  }
  const name = nameOf(pattern);
  return name === "" ? [] : [{ name, value }];
};

const itemOf = (
  pattern: unknown,
  values: readonly unknown[],
  index: number,
): unknown =>
  isRecord(pattern) && pattern["type"] === "RestElement"
    ? values.slice(index)
    : values[index];

const elements = (value: unknown): readonly unknown[] | undefined =>
  isRecord(value) && value["type"] === "ArrayExpression"
    ? listOf(value["elements"])
    : undefined;

const variables = (pattern: unknown, value: unknown): Binding[] => {
  if (!isRecord(pattern)) {
    return [];
  }
  const { type } = pattern;
  if (type === "ObjectPattern") {
    return listOf(pattern["properties"]).flatMap((property) =>
      objectKeys(property, value, variables),
    );
  }
  if (type === "ArrayPattern") {
    const items = elements(value);
    return listOf(pattern["elements"]).flatMap((item, index) =>
      variables(item, items === undefined ? value : itemOf(item, items, index)),
    );
  }
  return single(pattern, value, variables);
};

const local = (node: Node, nodes: readonly Node[]): Binding[] => {
  switch (node["type"]) {
    case "AssignmentExpression": {
      return variables(node["left"], node["right"]);
    }
    case "VariableDeclarator": {
      const { id, init } = node;
      if (
        isRecord(id) &&
        id["type"] === "ArrayPattern" &&
        nameOf(init) !== ""
      ) {
        const array = nodes.find(
          (item) =>
            nameOf(item["id"]) === nameOf(init) &&
            elements(item["init"]) !== undefined,
        );
        return variables(id, array?.["init"] ?? init);
      }
      return variables(id, init);
    }
    case "FunctionDeclaration": {
      return variables(node["id"], node);
    }
    case "ImportSpecifier": {
      return variables(node["local"], node["imported"]);
    }
    default: {
      return [];
    }
  }
};

const aliasesFor = (
  name: string,
  bindings: readonly Binding[],
): Set<string> => {
  const aliases = new Set([name]);
  for (const alias of aliases) {
    for (const binding of bindings) {
      if (nameOf(binding.value) === alias) {
        aliases.add(binding.name);
      }
    }
  }
  return aliases;
};

const parameters = (value: Node, args: readonly unknown[]): Binding[] => {
  const found: Binding[] = [];
  const params = listOf(value["params"]);
  for (const [index, param] of params.entries()) {
    for (const entry of variables(param, itemOf(param, args, index))) {
      found.push({ ...entry, scope: value });
    }
  }
  return found;
};

const forwarded = (
  binding: Binding,
  calls: readonly Node[],
  bindings: readonly Binding[],
): Binding[] => {
  const { name, value } = binding;
  if (!isRecord(value) || !CALLBACK.has(value["type"])) {
    return [];
  }
  const names = aliasesFor(name, bindings);
  const found: Binding[] = [];
  for (const call of calls) {
    if (names.has(nameOf(call["callee"]))) {
      found.push(...parameters(value, listOf(call["arguments"])));
    }
  }
  return found;
};

const writes = (node: Node): Binding[] => {
  const { left, callee } = node;
  if (
    node["type"] === "AssignmentExpression" &&
    isRecord(left) &&
    MEMBER.has(left["type"])
  ) {
    return [{ name: rootOf(left), value: node }];
  }
  if (
    CALL.has(node["type"]) &&
    isRecord(callee) &&
    nameOf(callee["object"]) === "Object" &&
    nameOf(callee["property"]) === "assign"
  ) {
    const [target, ...values] = listOf(node["arguments"]);
    return values.map((value) => ({ name: nameOf(target), value }));
  }
  return [];
};

const mutations = (
  nodes: readonly Node[],
  bindings: readonly Binding[],
): Binding[] => {
  const written = nodes.flatMap((node) => writes(node));
  const output: Binding[] = [];
  for (const binding of bindings) {
    const source = nameOf(binding.value);
    if (source !== "") {
      const names = aliasesFor(source, bindings);
      for (const change of written) {
        if (names.has(change.name)) {
          output.push({ name: source, value: change.value });
        }
      }
    }
  }
  return [...written, ...output];
};

const bindingsOf = (nodes: readonly Node[]): Binding[] => {
  const bindings = nodes.flatMap((node) => local(node, nodes));
  const calls = nodes.filter((node) => CALL.has(node["type"]));
  return [
    ...bindings,
    ...bindings.flatMap((binding) => forwarded(binding, calls, bindings)),
    ...mutations(nodes, bindings),
  ];
};

const boundTo = (binding: Binding, node: Node): boolean => {
  if (binding.name !== node["name"]) {
    return false;
  }
  if (binding.scope === undefined) {
    return true;
  }
  const { start, end } = spanOf(binding.scope);
  const position = spanOf(node);
  return position.start >= start && position.end <= end;
};

const namespaces = (
  nodes: readonly Node[],
  bindings: readonly Binding[],
): Set<string> => {
  const names: string[] = [];
  for (const { type, specifiers, source } of nodes) {
    if (type === "ImportDeclaration" && keyOf(source) === "vitest") {
      for (const item of listOf(specifiers)) {
        assert.ok(isRecord(item));
        if (item["type"] === "ImportNamespaceSpecifier") {
          names.push(...aliasesFor(nameOf(item["local"]), bindings));
        }
      }
    }
  }
  return new Set(names);
};
export {
  CALL,
  CALLBACK,
  MEMBER,
  bindingsOf,
  boundTo,
  keyOf,
  nameOf,
  namespaces,
  rootOf,
};
export type { Binding };
