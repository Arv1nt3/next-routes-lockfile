import type { Node } from "./source-text.ts";
import assert from "node:assert/strict";
import { isBuiltin } from "node:module";
import { isRecord } from "../src/shared/guards.ts";
import path from "node:path";
import { sourceOf } from "./source-text.ts";

// A project's own adapter is resolved at run time and loaded by file URL.
// Keep package imports literal so the build can check every dependency.
const externalURL = (source: Node): boolean => {
  const { object, property } = source;
  return (
    isRecord(property) &&
    property["name"] === "href" &&
    isRecord(object) &&
    isRecord(object["callee"]) &&
    object["callee"]["name"] === "pathToFileURL"
  );
};

// Babel uses source for import, re-export, import() and import types.
const localImports = (file: string, node: Node): string[] => {
  const reference =
    node["type"] === "TSExternalModuleReference"
      ? node["expression"]
      : node["source"];
  if (!isRecord(reference) || externalURL(reference)) {
    return [];
  }
  const { value } = reference;
  assert.ok(typeof value === "string", `Use a literal import in ${file}.`);
  if (isBuiltin(value)) {
    return [];
  }
  assert.match(value, /^\.\.?\//u, `Unexpected import ${value} in ${file}.`);
  const name = file.endsWith(".d.ts")
    ? value.replace(/\.js$/u, ".d.ts")
    : value;
  return [path.posix.join(path.posix.dirname(file), name)];
};

const dependencies = (file: string, text: string): string[] => {
  const tree = sourceOf(file, text);
  assert.ok(tree, `Could not parse ${file} for packaging.`);
  return tree.nodes.flatMap((node) => localImports(file, node));
};

/**
 * Follows runtime and declaration imports separately. Only paths in the
 * compiler's inventory can enter the package, even through parent imports.
 * @param entries - Public paths relative to dist, including the executable.
 * @param outputs - Relative name and text of each emitted file.
 * @returns The complete set of files to install.
 */
const reachable = (
  entries: readonly string[],
  outputs: readonly (readonly [string, string])[],
): ReadonlySet<string> => {
  const files = new Map(outputs);
  const needed = new Set(entries);
  for (const file of needed) {
    const text = files.get(file);
    assert.ok(text !== undefined, `Missing package entry ${file}.`);
    for (const dependency of dependencies(file, text)) {
      assert.ok(
        files.has(dependency),
        `Missing ${dependency} imported by ${file}.`,
      );
      needed.add(dependency);
    }
  }
  return needed;
};

export { reachable };
