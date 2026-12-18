#!/usr/bin/env bash
# Exercise the exact classifier with local repositories, including a shallow fork merge.
(
set -eo pipefail
classifier="${PWD}/.github/ci-scope.sh"
workspace="$(mktemp -d /tmp/next-routes-lock-scope.XXXXXXXX)"
[[ "$workspace" =~ ^/tmp/next-routes-lock-scope\.[a-zA-Z0-9]{8}$ ]] || exit 1
trap 'rm -rf -- "$workspace"' EXIT
isolated=(env -i "PATH=$PATH" "HOME=$workspace" "RUNNER_TEMP=$workspace"
  GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=file GIT_TERMINAL_PROMPT=0)

fixture_git() {
  "${isolated[@]}" git -c user.name=Fixture -c user.email=fixture@example.invalid "$@"
}

record_revision() {
  fixture_git add -A
  fixture_git commit --quiet --allow-empty -m "$1"
  fixture_git rev-parse HEAD
}

expect_scope() {
  local expected="$1" event="$2" base="$3" sha head actual
  sha="${5-$(fixture_git rev-parse HEAD)}"
  head="${4-$sha}"
  actual="$("${isolated[@]}" "GITHUB_EVENT_NAME=$event" "GITHUB_SHA=$sha" \
    "BASE_SHA=$base" "HEAD_SHA=$head" bash --noprofile --norc -eo pipefail "$classifier")"
  if [[ "$actual" != "$expected" ]]; then
    echo "Expected $expected, got '$actual' for $event at $sha (base $base, head $head)" >&2
    exit 1
  fi
}

fixture_git init --quiet -b main "$workspace/base"
cd "$workspace/base"
mkdir docs src
echo original > README.md
echo code > src/app.ts
initial="$(record_revision initial)"
echo edited >> README.md
for file in CODE_OF_CONDUCT.md PRIVACY.md SECURITY.md SUPPORT.md docs/builds.md docs/next-routes-lockfile.gif; do
  echo added > "$file"
done
first="$(record_revision documentation)"
expect_scope docs push "$initial"
for event in workflow_dispatch schedule workflow_call release pull_request_target; do
  expect_scope full "$event" "$initial"
done
for invalid in '' HEAD^ "${initial:0:7}" 0000000000000000000000000000000000000000; do
  expect_scope full push "$invalid"
done
expect_scope full push "$initial" ""
expect_scope full push "$initial" "$initial"
expect_scope full push "$initial" "$first" "$initial"
expect_scope full pull_request "$initial" "$first"

echo edited >> docs/builds.md
second="$(record_revision guide)"
expect_scope docs push "$initial"
fixture_git clone --quiet --no-local --depth=2 . "$workspace/shallow"
cd "$workspace/shallow"
expect_scope full push "$initial"
expect_scope docs push "$first"

# The target gained code after the fork. Only the merge relative to its first
# parent reveals the effective change, even without the original fork point.
cd "$workspace/base"
fixture_git clone --quiet --no-local . "$workspace/fork"
echo target >> src/app.ts
target="$(record_revision target)"
cd "$workspace/fork"
echo demo >> README.md
source_head="$(record_revision demo)"
cd "$workspace/base"
fixture_git fetch --quiet "$workspace/fork" main
fixture_git merge --quiet --no-ff -m demo FETCH_HEAD
merge="$(fixture_git rev-parse HEAD)"
fixture_git clone --quiet --no-local --depth=2 . "$workspace/merged"
cd "$workspace/merged"
expect_scope docs pull_request "$target" "$source_head"
expect_scope full pull_request "$source_head" "$target"
expect_scope full pull_request "$target" "$merge"
expect_scope full pull_request "$target" ""
expect_scope full pull_request "" "$source_head"

# A documentation-only follow-up cannot hide code already in this PR.
cd "$workspace/fork"
echo feature > src/feature.ts
feature="$(record_revision feature)"
echo guide >> README.md
followup="$(record_revision followup)"
expect_scope docs push "$feature"
expect_scope full push "$second"
cd "$workspace/base"
fixture_git fetch --quiet "$workspace/fork" main
fixture_git merge --quiet --no-ff -m feature FETCH_HEAD
expect_scope full pull_request "$merge" "$followup"

expect_full_push() {
  local before
  before="$(fixture_git rev-parse HEAD)"
  record_revision "$1" > /dev/null
  expect_scope full push "$before"
}

expect_full_push unchanged
fixture_git mv src/app.ts docs/moved.md
expect_full_push rename
fixture_git rm --quiet docs/moved.md
expect_full_push deletion
ln -s ../README.md docs/link.md
expect_full_push symlink
chmod +x docs/builds.md
expect_full_push executable
echo extra >> README.md
echo code >> src/feature.ts
expect_full_push mixed
for file in AGENTS.md CONTRIBUTING.md package.json docs/demo.js src/README.md $'docs/file.md\nother.ts'; do
  echo extra > "$file"
  expect_full_push "$file"
done
)
