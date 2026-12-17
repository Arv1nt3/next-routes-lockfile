#!/usr/bin/env bash
# Run from the checkout root on pinned Linux. All shards read the same files,
# so a new module participates without updating a list of paths or folders.
set -eo pipefail
node --input-type=module <<'NODE'
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { matchesGlob } from "node:path";
import config from "./stryker.config.mjs";

const { SHARD, TOTAL } = process.env;
const index = Number(SHARD);
const count = Number(TOTAL);
assert.ok(Number.isSafeInteger(index) && index > 0 && index <= count, "Invalid shard");
assert.ok(Number.isSafeInteger(count) && count > 0, "Invalid shard count");

const [include, ...omissions] = config.mutate;
assert.ok(include.startsWith("src/") && omissions.every(pattern => pattern.startsWith("!")),
  "Review mutation shards when changing the shape of the Stryker patterns");
const files = [];
for (const entry of await readdir("src", { recursive: true, withFileTypes: true })) {
  const name = entry.parentPath + "/" + entry.name;
  if (!matchesGlob(name, include) || omissions.some(pattern => matchesGlob(name, pattern.slice(1)))) {
    continue;
  }
  // Stryker splits the argument on commas, parses ranges and expands globs.
  assert.ok(entry.isFile() && /^src\/[A-Za-z0-9._/-]+$/u.test(name),
    "Cannot pass this source path literally to Stryker: " + JSON.stringify(name));
  // Nonblank lines outside conventional comments approximate mutation work.
  // This weight affects placement only. Even a types-only file participates.
  const source = await readFile(name, "utf8");
  const lines = source.split("\n").filter(line => !/^\s*(?:$|\/\/|\/\*|\*)/u.test(line));
  files.push({ name, weight: Math.max(1, lines.length) });
}
assert.ok(files.length >= count, "A mutation shard would have no files");
// Assign the largest remaining file to the lightest shard. Break ties by
// path and shard number so filesystem enumeration order cannot change a job.
files.sort((left, right) => right.weight - left.weight || (left.name < right.name ? -1 : 1));
const shards = Array.from({ length: count }, () => ({ files: [], weight: 0 }));
for (const file of files) {
  let target = shards[0];
  for (const shard of shards) {
    if (shard.weight < target.weight) target = shard;
  }
  target.files.push(file.name);
  target.weight += file.weight;
}
const selection = shards[index - 1].files;
assert.ok(selection.length > 0, "Empty mutation shard");
console.log(selection.join(","));
NODE
