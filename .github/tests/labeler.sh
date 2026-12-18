#!/usr/bin/env bash
# Run from the checkout root. Check the privileged workflow without a token.
set -eo pipefail
node --input-type=module <<'NODE'
import assert from "node:assert/strict";
import { matchesGlob } from "node:path";
import { parse } from "yaml";
import { readFile } from "node:fs/promises";

const workflow = parse(await readFile(".github/workflows/labeler.yml", "utf8"));
const [step] = workflow.jobs.labeler.steps;
const timeout = 3;
assert.match(step.uses, /^actions\/labeler@[a-f0-9]{40}$/u);
// A checkout, script or extra job could execute PR code with write access.
assert.deepEqual(workflow, {
  name: "Pull request labels",
  on: { pull_request_target: { branches: ["main"], types: ["opened", "synchronize", "reopened"] } },
  permissions: {},
  concurrency: {
    group: "label-pr-${{ github.event.pull_request.number }}",
    "cancel-in-progress": true,
  },
  jobs: {
    labeler: {
      if: "github.repository_id == '1487689413' && github.repository_owner_id == '33637531'",
      "runs-on": "ubuntu-latest",
      "timeout-minutes": timeout,
      permissions: { contents: "read", "pull-requests": "write" },
      steps: [{ uses: step.uses, with: { "sync-labels": false } }],
    },
  },
});

const config = parse(await readFile(".github/labeler.yml", "utf8"));
assert.deepEqual(Object.keys(config).sort(), ["adapter", "cli", "documentation", "github_actions", "tests"]);
const rules = new Map();
for (const [label, matches] of Object.entries(config)) {
  const globs = matches[0]["changed-files"][0]["any-glob-to-any-file"];
  assert.ok(Array.isArray(globs) && globs.length, label);
  assert.deepEqual(matches, [{ "changed-files": [{ "any-glob-to-any-file": globs }] }], label);
  rules.set(label, globs);
}

function expectLabels(file, ...expected) {
  const labels = [];
  for (const [label, globs] of rules) {
    if (globs.some(glob => matchesGlob(file, glob))) labels.push(label);
  }
  assert.deepEqual(labels.sort(), expected, file);
}

expectLabels("README.md", "documentation");
expectLabels("docs/next-routes-lockfile.gif", "documentation");
expectLabels("action.yml", "github_actions");
expectLabels(".github/ci-scope.sh", "github_actions");
expectLabels(".github/labeler.yml", "github_actions");
expectLabels(".github/workflows/ci.yml", "github_actions");
expectLabels(".github/tests/labeler.sh", "github_actions", "tests");
expectLabels("fixtures/drift/next-routes.lock", "tests");
expectLabels("integration/lockfiles.test.ts", "tests");
expectLabels("scripts/assemble.test.ts", "tests");
expectLabels("scripts/repository.fixtures.ts", "tests");
expectLabels("vitest.integration.config.ts", "tests");
expectLabels("stryker.config.mjs", "tests");
expectLabels("src/bin.ts", "cli");
expectLabels("src/cli/commands.ts", "cli");
expectLabels("src/report/report.fixtures.ts", "cli", "tests");
expectLabels("src/adapter.ts", "adapter");
expectLabels("src/adapter-loader.test.ts", "adapter", "tests");
expectLabels("src/adapter/read-build.ts", "adapter");
expectLabels("src/build/run-build.test.ts", "adapter", "tests");
expectLabels("src/core/lockfile.ts");
expectLabels("package.json");
NODE
