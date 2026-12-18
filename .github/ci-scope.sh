#!/usr/bin/env bash
# Inspect the actual checkout. Missing history or an unexpected event requires full CI.
set -eo pipefail

documentation_only() {
  local revision path meta found=false
  for revision in "$BASE_SHA" "$HEAD_SHA" "$GITHUB_SHA"; do
    [[ "$revision" =~ ^[0-9a-f]{40}$ ]] || return 1
  done
  [[ "$(git rev-parse --verify HEAD)" == "$GITHUB_SHA" ]] || return 1
  case "$GITHUB_EVENT_NAME" in
    pull_request)
      # Compare the synthetic merge to its target, including earlier PR commits.
      [[ "$(git rev-parse --verify --quiet HEAD^1)" == "$BASE_SHA" ]] || return 1
      [[ "$(git rev-parse --verify --quiet HEAD^2)" == "$HEAD_SHA" ]] || return 1
      ;;
    push)
      [[ "$HEAD_SHA" == "$GITHUB_SHA" ]] || return 1
      git rev-parse --verify --quiet "$BASE_SHA^{commit}" > /dev/null || return 1
      git merge-base --is-ancestor "$BASE_SHA" HEAD || return 1
      ;;
    *) return 1 ;;
  esac

  # NUL delimiters keep unusual filenames intact. A move out of source must
  # still appear as a deletion, even when the new path looks like a guide.
  git diff --raw --no-abbrev --no-renames --no-ext-diff --no-textconv -z \
    "$BASE_SHA" "$GITHUB_SHA" -- > "$changes" || return 1
  while IFS= read -r -d '' meta; do
    IFS= read -r -d '' path || return 1
    case "$meta" in
      ':100644 100644 '*" M"|':000000 100644 '*" A") ;;
      *) return 1 ;;
    esac
    case "$path" in
      README.md|CODE_OF_CONDUCT.md|PRIVACY.md|SECURITY.md|SUPPORT.md) ;;
      *) [[ "$path" =~ ^docs/[A-Za-z0-9._-]+\.(md|gif)$ ]] || return 1 ;;
    esac
    found=true
  done < "$changes"
  [[ "$found" == true ]]
}

if changes="$(mktemp "${RUNNER_TEMP}/ci-scope.XXXXXXXX")"; then
  trap 'rm -f -- "$changes"' EXIT
  if documentation_only; then
    echo docs
    exit 0
  fi
fi
echo full
