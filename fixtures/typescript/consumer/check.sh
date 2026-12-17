#!/usr/bin/env bash
# The separate Next.js fixture intentionally uses the checkout's types.
# Here only the installed archive and the compiler's own libraries may load.
set -eo pipefail
root="${PWD}"
consumer="$(mktemp -d "${RUNNER_TEMP:?}/packed-types.XXXXXXXX")"
cp fixtures/typescript/consumer/{contract.ts,tsconfig.json} "${consumer}"
cd "${consumer}"
echo '{"private":true,"type":"module"}' > package.json
npm install --offline --no-save --no-package-lock --no-audit --no-fund --ignore-scripts -- "${TARBALL:?}"

check_types() {
  node "${root}/node_modules/typescript/bin/tsc" --project . --listFiles "$@" | tee files.txt
  node --input-type=module - "${root}" <<'NODE'
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";

const modules = path.resolve(process.argv[2], "node_modules");
const dist = path.resolve("node_modules/next-routes-lockfile/dist");
const installed = await readdir("node_modules");
assert.deepEqual(installed.filter(name => !name.startsWith(".")), ["next-routes-lockfile"]);
const files = await readdir(dist, { recursive: true });
const expected = new Set(files.filter(file => file.endsWith(".d.ts")).map(file => path.join(dist, file)));
assert.ok(expected.has(path.join(dist, "index.d.ts")));
assert.ok(expected.has(path.join(dist, "adapter.d.ts")));
expected.add(path.resolve("contract.ts"));

const sources = await readFile("files.txt", "utf8");
for (const source of sources.trim().split(/\r?\n/u)) {
  const file = path.resolve(source);
  const relative = path.relative(modules, file).split(path.sep).join("/");
  if (!/^(?:typescript|@typescript\/typescript-[^/]+)\/lib\/lib\.[\w.]+\.d\.ts$/u.test(relative)) {
    assert.ok(expected.delete(file), "Unexpected type source: " + file);
  }
}
assert.deepEqual([...expected], [], "Some packed declarations were not checked");
NODE
}

check_types
check_types --module esnext --moduleResolution bundler
