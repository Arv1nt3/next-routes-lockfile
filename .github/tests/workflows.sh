#!/usr/bin/env bash
# Exercise the exact workflow scripts without a token, network clients or
# package manager. Only the listed tools and recording stubs reach the child.
set -eo pipefail
sandbox="$(mktemp -d /tmp/next-routes-lock-ci.XXXXXXXX)"
[[ "${sandbox}" =~ ^/tmp/next-routes-lock-ci\.[a-zA-Z0-9]{8}$ ]]
trap 'rm -rf -- "${sandbox}"' EXIT
mkdir "${sandbox}/bin" "${sandbox}/test"
for tool in bash cat grep gzip jq node tar tee openssl base64; do
  ln -s "$(command -v "${tool}")" "${sandbox}/bin/${tool}"
done
bash --noprofile --norc -eo pipefail .github/tests/scope.sh
bash --noprofile --norc -eo pipefail .github/tests/routing.sh
bash --noprofile --norc -eo pipefail .github/tests/labeler.sh
cp .github/tests/stubs.sh "${sandbox}/stubs.sh"

SANDBOX="${sandbox}" node --input-type=module <<'NODE'
import { readFile, writeFile } from "node:fs/promises";
import { parse } from "yaml";
import assert from "node:assert/strict";
const workflows = {};
const files = {};
for (const name of ["ci", "full", "release", "title", "pack", "verify", "action"]) {
  workflows[name] = parse(await readFile(".github/workflows/" + name + ".yml", "utf8"));
  files[name] = workflows[name].jobs;
}
const { guard, publish, release, complete } = files.release;
const { verify } = files.verify;
const { versions, next, required } = files.full;
const guide = await readFile("CONTRIBUTING.md", "utf8");
const command = guide.match(/```bash\n(set -eo pipefail\ngh api [\s\S]*?)\n```/u);
assert.ok(command, "Missing owner release listing");
// Compare the CI steps to the local gate, including every mutation shard.
const { check, mutations } = files.full;
const { ci } = workflows;
assert.deepEqual(Object.keys(ci.on).sort(), ["pull_request", "push", "schedule", "workflow_call", "workflow_dispatch"]);
assert.equal(ci.on.pull_request, null);
assert.equal(ci.concurrency.group, "ci-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}");
assert.equal(ci.concurrency["cancel-in-progress"], "${{ github.event_name == 'pull_request' }}");
const { authorize } = files.ci;
assert.ok(authorize, "CI must authorize the revision before running PR code");
const gate = [
  "${{ (github.event_name != 'pull_request' || (",
  "github.repository_id == '1487689413' && github.repository_owner_id == '33637531' &&",
  "github.event.pull_request.head.repo.id == 1487689413 &&",
  "github.event.pull_request.user.id == 33637531 && github.event.sender.id == 33637531 &&",
  "github.actor_id == '33637531' && github.actor == 'Arv1nt3' && github.triggering_actor == 'Arv1nt3' &&",
  "(github.event.action == 'opened' || (github.event.action == 'synchronize' &&",
  "github.event.after && github.event.after == github.event.pull_request.head.sha))",
  ")) && 'ci-automatic' || 'pr-ci' }}",
].join(" ");
assert.deepEqual(authorize.environment, { name: gate, deployment: false });
assert.deepEqual(workflows.title.on, {
  pull_request: { types: ["opened", "edited", "reopened", "synchronize"] },
});
assert.deepEqual(workflows.title.concurrency, {
  group: "title-${{ github.ref }}",
  "cancel-in-progress": true,
});
assert.deepEqual(Object.keys(files.title), ["title"]);
const title = files.title.title;
// The automatic job must only validate title text, without loading PR code.
assert.equal(title.environment, undefined, "Title validation must not wait for CI approval");
assert.deepEqual(workflows.title.permissions, {});
assert.equal(title.name, "Pull request title");
for (const job of [authorize, title]) {
  assert.deepEqual(job.permissions, {});
  assert.equal(job["runs-on"], "ubuntu-latest");
  assert.equal(job.if, undefined);
  assert.equal(job["continue-on-error"], undefined);
  assert.equal(job.needs, undefined);
  assert.equal(job.steps.some(step => step.uses), false);
}
assert.equal(authorize.steps.length, 1);
assert.deepEqual(authorize.steps[0].env, { GATE: gate, REVIEW: "${{ vars.PR_CI_REVIEW }}" });
assert.equal(title.steps.length, 1);
const [validateTitle] = title.steps;
assert.equal(validateTitle.shell, "bash");
assert.deepEqual(validateTitle.env, { TITLE: "${{ github.event.pull_request.title }}" });
assert.ok(!validateTitle.run.includes("${{"), "Pass title text as data outside the script");
for (const [id, job] of Object.entries(files.full)) {
  if (id === "required") continue;
  assert.equal(job.needs, id === "next" ? "versions" : undefined, id);
  assert.equal(job.if, undefined, id);
}
const hosted = "${{ github.event_name == 'pull_request' && 'ubuntu-latest' || vars.RUNS_ON || 'ubuntu-latest' }}";
for (const job of [check, files.full["oldest-node"], mutations, next, files.action.action]) {
  assert.equal(job["runs-on"], hosted);
}
assert.equal(files.full.windows["runs-on"], "windows-latest");
assert.equal(files.full.macos["runs-on"], "macos-latest");
assert.equal(versions["runs-on"], "ubuntu-latest");
const { updates } = parse(await readFile(".github/dependabot.yml", "utf8"));
assert.deepEqual(updates.map(item => item["package-ecosystem"]), ["npm", "github-actions"]);
for (const item of updates) {
  assert.deepEqual(item.cooldown, { "default-days": 7 });
  assert.equal(item["open-pull-requests-limit"], 1);
  assert.deepEqual(Object.values(item.groups), [{ "applies-to": "version-updates", patterns: ["*"] }]);
}
assert.ok(mutations, "Missing parallel mutation jobs");
assert.deepEqual(required.needs, Object.keys(files.full).filter(name => name !== "required"));
assert.deepEqual(mutations.strategy, {
  "fail-fast": false,
  matrix: { shard: [1, 2, 3, 4, 5, 6] },
});
assert.equal(mutations["continue-on-error"], undefined);
assert.equal(mutations.if, undefined);
assert.equal(mutations["runs-on"], check["runs-on"]);
assert.ok(check.strategy.matrix.include.some(row => row.node === ""));
const source = check.steps.find(step => step.name === "Check the source and package");
assert.equal(source.if, "matrix.node == ''");
assert.equal(source["continue-on-error"], undefined);
const local = JSON.parse(await readFile("package.json", "utf8")).scripts.check.split(" && ");
assert.equal(local.filter(step => step === "npm run test:mutation").length, 1);
assert.deepEqual(source.run.trim().split("\n"), local.filter(step => step !== "npm run test:mutation"));
const shard = mutations.steps.at(-1);
assert.deepEqual(shard.env, {
  SHARD: "${{ matrix.shard }}",
  TOTAL: "${{ strategy.job-total }}",
});
assert.equal(shard.shell, "bash");
assert.equal(check.if, undefined);
assert.equal(check["continue-on-error"], undefined);
const scripts = {
  shard,
  draft: {run: command[1]},
  authorize: authorize.steps[0],
  title: validateTitle,
  oldest: files.full["oldest-node"].steps.at(-1),
  ci: required.steps.at(-1),
  complete: complete.steps.at(-1),
  registry: guard.steps.find(step => step.id === "registry"),
  bytes: verify.steps.at(-2),
  file: publish.steps.find(step => step.id === "file"),
  publish: publish.steps.at(-1),
  release: release.steps.at(-1),
  verify: verify.steps.at(-1),
  list: versions.steps.at(-2),
  lane: next.steps.at(-1),
};
for (const job of [guard, files.pack.pack, publish, verify, release, complete]) {
  assert.deepEqual(job.steps[0], guard.steps[0]);
}
assert.equal(scripts.registry.run, publish.steps.find(step => step.id === "registry").run);
scripts.owner = guard.steps[0];
for (const [name, step] of Object.entries(scripts)) {
  assert.equal(typeof step.run, "string", name);
  assert.equal(step["continue-on-error"], undefined, name);
  assert.equal(step.if, undefined, name);
  await writeFile(process.env.SANDBOX + "/" + name + ".sh", step.run);
}
// Enumerate all success, failure, skipped, cancelled and missing combinations.
// The actual extracted Bash comparison is also executed per job below.
for (const [name, job] of [["ci", required], ["complete", complete]]) {
  assert.equal(job.if, "always()");
  assert.equal(job["continue-on-error"], undefined);
  assert.equal(job.steps.at(-1).env.RESULTS, "${{ join(needs.*.result, ' ') }}");
  const values = ["success", "failure", "skipped", "cancelled", ""];
  const count = job.needs.length;
  const expected = scripts[name].run.match(/^ *test "\$\{RESULTS\}" = "([a-z ]+)"$/mu)[1];
  for (let mask = 0; mask < values.length ** count; mask++) {
    const results = Array.from({length: count}, (_, index) =>
      values[Math.floor(mask / values.length ** index) % values.length]);
    assert.equal(results.join(" ") === expected, results.every(value => value === "success"));
  }
  console.log(name, values.length ** count, "dependency combinations");
}
NODE

# Exercise the extracted job with a recording npm. The selection must match
# the whole local source set, including files with no generated mutants.
cat > "${sandbox}/record.sh" <<'STUB'
npm() {
  [[ "$#" = 5 && "$1" = run && "$2" = test:mutation && "$3" = -- && "$4" = --mutate && -n "$5" ]] || exit 98
  IFS=, read -ra targets <<< "$5"
  printf '%s\n' "$5" >> "${RUNNER_TEMP}/parts"
  if [[ -n "${GITHUB_STEP_SUMMARY}" ]]; then echo "Vitest Test Report" >> "$GITHUB_STEP_SUMMARY"; fi
  echo "INFO Instrumenter Instrumented $((${#targets[@]} - MISSING)) source file(s) with 10 mutant(s)"
  if [[ "${RESULT:-0}" = 0 ]]; then
    printf 'All files | \033[32m100.00\033[39m | 100.00 | 9 | 1 | 0 | 0 | 0 |\n'
  fi
  return "${RESULT:-0}"
}
STUB
shard_run() {
  : > "${sandbox}/summary"
  env -i "PATH=${sandbox}/bin" "BASH_ENV=${sandbox}/record.sh" "RUNNER_TEMP=${sandbox}" "MISSING=${4:-0}" \
    "GITHUB_STEP_SUMMARY=${sandbox}/summary" \
    "SHARD=$1" "TOTAL=$2" "RESULT=${3:-0}" bash --noprofile --norc -eo pipefail "${sandbox}/shard.sh"
}
for part in {1..6}; do
  shard_run "${part}" 6 > /dev/null
  if grep -Eq 'Vitest Test Report|Failed' "${sandbox}/summary"; then echo 'Unexpected failure report'; exit 1; fi
  test "$(grep -c '^### Mutation tests' "${sandbox}/summary")" = 1
  grep -Fq "shard ${part} of 6" "${sandbox}/summary"
  grep -Fq '| 100.00% | 9 | 1 | 0 | 0 | 0 |' "${sandbox}/summary"
done
for bad in 0 7 1.5 invalid; do
  if shard_run "${bad}" 6 > /dev/null 2>&1; then exit 1; fi
done
SANDBOX="${sandbox}" node --input-type=module <<'NODE'
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const lines = (await readFile(process.env.SANDBOX + "/parts", "utf8")).trim().split("\n");
assert.equal(lines.length, 6);
assert.ok(lines.every(line => line.length > 0));
const expected = [];
for (const file of await readdir("src", { recursive: true, withFileTypes: true })) {
  if (file.parentPath === "src" || !file.isFile()) continue;
  if (/\.[cm]?ts$/u.test(file.name) && !/\.(?:fixtures|test)\.[cm]?ts$/u.test(file.name)) {
    expected.push(file.parentPath + "/" + file.name);
  }
}
assert.deepEqual(lines.flatMap(line => line.split(",")).sort(), expected.sort());
console.log("Every mutation target covered once:", expected.length);
NODE
status=0
shard_run 1 6 19 > /dev/null || status=$?
test "${status}" = 19
grep -Fq 'Failed' "${sandbox}/summary"
grep -Fq 'Stryker totals unavailable' "${sandbox}/summary"
if shard_run 1 6 0 1 > /dev/null; then exit 1; fi
grep -Fq 'Failed' "${sandbox}/summary"

# A case checks the observed exit and the exact write sequence, even after
# refusal. A missing command or failed test fixture is never an expected exit.
repo="${PWD}"
cd "${sandbox}/test"
sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
digest="sha512-$(printf abc | openssl dgst -sha512 -binary | base64 --wrap=0)"
setup=(
  "PATH=${sandbox}/bin" "BASH_ENV=${sandbox}/stubs.sh"
  "RUNNER_TEMP=${PWD}" "GITHUB_WORKSPACE=${PWD}" "GITHUB_OUTPUT=${PWD}/output"
  "NAME=next-routes-lockfile" "VERSION=0.1.0" "TAG=v0.1.0" "NPM_VERSION=12.2.3"
  "GITHUB_ACTOR=Arv1nt3" "GITHUB_ACTOR_ID=33637531" "GITHUB_TRIGGERING_ACTOR=Arv1nt3"
  "GITHUB_REPOSITORY=Arv1nt3/next-routes-lockfile" "GITHUB_REPOSITORY_ID=1487689413"
  "GITHUB_REPOSITORY_OWNER_ID=33637531" "GITHUB_SERVER_URL=https://github.com"
  "GITHUB_REF=refs/heads/main" "GITHUB_SHA=${sha}" "GITHUB_WORKFLOW_SHA=${sha}"
  "GITHUB_WORKFLOW_REF=Arv1nt3/next-routes-lockfile/.github/workflows/release.yml@refs/heads/main"
  "GITHUB_EVENT_NAME=workflow_dispatch" "GITHUB_RUN_ID=123" "GITHUB_RUN_ATTEMPT=2"
  "COMMIT=${sha}" "APPROVED=${digest}" "PACKED=${digest}"
)
cases=0
check() {
  local step="$1" expected="$2" writes="$3" status=0
  shift 3
  : > calls
  : > output
  : > lookups
  env -i "${setup[@]}" "$@" bash --noprofile --norc -eo pipefail "${sandbox}/${step}.sh" > log 2>&1 || status=$?
  if [[ "${status}" != "${expected}" || "$(<calls)" != "${writes}" ]]; then
    echo "Unexpected status ${status} or write sequence for ${step} $*"
    cat calls log
    exit 1
  fi
  cases=$((cases + 1))
}

for stage in ci complete; do
  size=8
  if [[ "${stage}" = complete ]]; then size=6; fi
  states=()
  for ((index=0; index<size; index++)); do states+=(success); done
  check "${stage}" 0 "" "RESULTS=${states[*]}"
  for ((index=0; index<size; index++)); do
    for status in failure skipped cancelled ""; do
      states[index]="${status}"
      check "${stage}" 1 "" "RESULTS=${states[*]}"
    done
    states[index]=success
  done
  check "${stage}" 1 "" RESULTS=
  check "${stage}" 1 "" RESULTS=success
done
source "${repo}/.github/tests/approval.sh"
check oldest 0 integration OLDEST_NODE=22.12.0 NODE_RUNTIME=v22.12.0
check oldest 1 "" OLDEST_NODE=22.12.0 NODE_RUNTIME=v22.12.1
check oldest 17 integration OLDEST_NODE=22.12.0 NODE_RUNTIME=v22.12.0 INTEGRATION_STATUS=17
for subject in $'\u2800' $'\u200b' $'\u00a0'; do
  check title 1 "" "TITLE=fix: ${subject}"
  check title 1 "" "TITLE=Revert \"${subject}\""
done
check title 0 "" 'TITLE=ci: check the PR title'
check title 1 "" 'TITLE=bad title'
check title 0 "" "TITLE=fix: ⠁"
check title 0 "" 'TITLE=Revert "✅"'

check draft 0 "" 'PAGES=[[]]'
test "$(<log)" = '[]'
check draft 0 "" 'PAGES=[[],[{"tag_name":"v0.1.0","draft":true,"html_url":"https://example.test/draft"}]]'
jq -e 'length == 1 and .[0].draft == true and .[0].tag_name == "v0.1.0"' log > /dev/null
check draft 18 "" 'PAGES=[[]]' GH_STATUS=18
for invalid in '' '[]' '[[{}]]' '[{}]' '[[]][[]]'; do
  check draft 5 "" "PAGES=${invalid}"
done

source "${repo}/.github/tests/registry.sh"
source "${repo}/.github/tests/publication.sh"
echo "Passed ${cases} offline workflow controls."
