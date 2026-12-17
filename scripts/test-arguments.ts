import { CALL, CALLBACK, MEMBER, boundTo, nameOf } from "./test-bindings.ts";
import { isList, isRecord } from "../src/shared/guards.ts";
import type { Binding } from "./test-bindings.ts";
import type { Node } from "./source-text.ts";
import assert from "node:assert/strict";

const EXPORT: ReadonlySet<unknown> = new Set([
  "ExportNamedDeclaration",
  "ExportDefaultDeclaration",
]);
const TABLE = new Set(["each", "for"]);

const actualArguments = (node: Node): readonly unknown[] => {
  assert.ok(isList(node["arguments"]));
  return node["arguments"];
};

const tableCall = (node: unknown): boolean => {
  if (!isRecord(node) || !CALL.has(node["type"])) {
    return false;
  }
  const { callee } = node;
  assert.ok(isRecord(callee));
  return TABLE.has(nameOf(callee["property"]));
};

const optionsOf = (value: unknown, table: boolean): unknown[] => {
  assert.ok(isRecord(value));
  if (!CALLBACK.has(value["type"])) {
    return [value];
  }
  assert.ok(isList(value["params"]));
  const [first, ...rest] = value["params"];
  const params = table ? rest : [first, ...rest];
  return params.filter(
    (param) => isRecord(param) && param["type"] === "ObjectPattern",
  );
};

// Spread arguments may contain both the name and the options. Values
// supplied to an each table become data for the callback.
const registration = (node: Node): unknown[] => {
  const [first, ...options] = actualArguments(node);
  if (isRecord(first) && first["type"] === "SpreadElement") {
    options.push(first);
  }
  const table = tableCall(node["callee"]);
  return options.flatMap((value) => optionsOf(value, table));
};

const optionSeeds = (
  nodes: readonly Node[],
  test: (node: unknown) => boolean,
): unknown[] => {
  const values: unknown[] = [];
  for (const node of nodes) {
    if (EXPORT.has(node["type"])) {
      values.push(node);
    }
    if (CALL.has(node["type"]) && test(node["callee"])) {
      values.push(...registration(node));
    }
  }
  return values;
};

const isCount = (node: unknown): boolean =>
  isRecord(node) && node["type"] === "NumericLiteral";
const countArgument = (value: unknown, bindings: readonly Binding[]): boolean =>
  isCount(value) ||
  (isRecord(value) &&
    bindings.some(
      (binding) => boundTo(binding, value) && isCount(binding.value),
    ));

// A stream can consume a count. A parameter supplied to a callback could
// instead be the test context, regardless of the name of the parameter.
const parameterOf = (receiver: Node, callable: Node): boolean => {
  if (!CALLBACK.has(callable["type"])) {
    return false;
  }
  const { params } = callable;
  assert.ok(isList(params));
  return params.some((param) =>
    boundTo({ name: nameOf(param), scope: callable, value: param }, receiver),
  );
};

const streamCall = (
  call: Node,
  bindings: readonly Binding[],
  nodes: readonly Node[],
): boolean => {
  const { callee } = call;
  assert.ok(isRecord(callee));
  const [first] = actualArguments(call);
  const { object, property } = callee;
  return (
    MEMBER.has(callee["type"]) &&
    nameOf(property) === "skip" &&
    countArgument(first, bindings) &&
    isRecord(object) &&
    !nodes.some((node) => parameterOf(object, node))
  );
};
export { optionSeeds, streamCall };
