#!/usr/bin/env bash
# Verify both routes and run the actual required check with simulated job results.
set -eo pipefail
node --input-type=module <<'NODE'
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { parse } from "yaml";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";

const workflow = async name => parse(await readFile(".github/workflows/" + name + ".yml", "utf8"));
const ci = await workflow("ci");
const heavy = await workflow("full");
const { scope, full, required } = ci.jobs;
const depth = 2;
const one = 1;
assert.deepEqual(ci.permissions, {});
assert.deepEqual(ci.on.push, { branches: ["main"] });
assert.deepEqual(Object.keys(ci.jobs), ["authorize", "scope", "full", "required"]);
assert.equal(scope.needs, "authorize");
assert.equal(scope.if, undefined);
assert.equal(scope["runs-on"], "ubuntu-latest");
assert.deepEqual(scope.permissions, { contents: "read" });
assert.deepEqual(scope.outputs, {
  mode: "${{ steps.scope.outputs.mode }}",
  documentation: "${{ steps.docs.outcome }}",
});
const [checkout, classify, setup, docs] = scope.steps;
assert.deepEqual(scope.steps, [checkout, classify, setup, docs]);
assert.match(checkout.uses, /^actions\/checkout@/u);
assert.deepEqual(checkout.with, { "fetch-depth": depth, "persist-credentials": false });
assert.equal(classify.id, "scope");
assert.equal(classify.if, undefined);
assert.deepEqual(classify.env, {
  BASE_SHA: "${{ github.event.pull_request.base.sha || github.event.before }}",
  HEAD_SHA: "${{ github.event.pull_request.head.sha || github.event.after }}",
});
assert.ok(classify.run.includes('mode="$(bash --noprofile --norc -eo pipefail .github/ci-scope.sh)"'));
assert.ok(classify.run.includes('echo "mode=$mode" >> "$GITHUB_OUTPUT"'));
assert.match(setup.uses, /^actions\/setup-node@/u);
assert.equal(setup.with["node-version-file"], ".node-version");
assert.equal(docs.id, "docs");
assert.equal(docs.shell, "bash");
for (const step of [setup, docs]) assert.equal(step.if, "steps.scope.outputs.mode == 'docs'");
const demo = "bash --noprofile --norc -eo pipefail .github/tests/readme.sh";
assert.deepEqual(docs.run.trim().split("\n"), [
  'npm install --global "npm@${NPM_VERSION}"',
  "npm ci",
  "npm run format:check",
  "npm run suppressions",
  "npx vitest run src/shared/links.test.ts src/cli/version.test.ts",
  demo,
]);

assert.deepEqual(full, {
  needs: "scope",
  if: "needs.scope.outputs.mode == 'full'",
  permissions: { contents: "read" },
  uses: "./.github/workflows/full.yml",
});
assert.deepEqual(Object.keys(heavy.on), ["workflow_call"]);
assert.deepEqual(heavy.permissions, {});
assert.ok(heavy.jobs.check.steps.some(step =>
  step.run === demo && step.if === "matrix.node == ''" && !step["continue-on-error"]));
assert.equal(required.name, "Required checks");
assert.deepEqual(required.needs, ["authorize", "scope", "full"]);
assert.equal(required.if, "always()");
assert.deepEqual(required.permissions, {});
assert.equal(required.steps.length, one);
const [verify] = required.steps;
for (const item of [scope, ...scope.steps, required, verify]) assert.equal(item["continue-on-error"], undefined);
assert.equal(verify.if, undefined);
assert.equal(verify.shell, "bash");
assert.deepEqual(verify.env, {
  AUTHORIZED: "${{ needs.authorize.result }}",
  SCOPE: "${{ needs.scope.result }}",
  MODE: "${{ needs.scope.outputs.mode }}",
  DOCS: "${{ needs.scope.outputs.documentation }}",
  FULL: "${{ needs.full.result }}",
});

const bash = promisify(execFile);
async function run(env) {
  await bash("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", verify.run], { env });
}
for (const route of [
  { MODE: "docs", DOCS: "success", FULL: "skipped" },
  { MODE: "full", DOCS: "skipped", FULL: "success" },
]) {
  const valid = { AUTHORIZED: "success", SCOPE: "success", ...route };
  await run(valid);
  for (const [field, expected] of Object.entries(valid)) {
    for (const value of ["success", "failure", "skipped", "cancelled", "docs", "full", ""]) {
      if (value !== expected) await assert.rejects(run({ ...valid, [field]: value }), { code: one });
    }
  }
}
console.log("Required checks accepted both routes and rejected incomplete or failing results");
NODE
