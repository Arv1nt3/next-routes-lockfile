# Loaded by BASH_ENV in each isolated script. No real network or write
# commands are in the child PATH. Only intended write attempts are recorded.
npm() {
  case "$1" in
    --version) echo 12.2.3 ;;
    root) echo "${PWD}/modules" ;;
    publish)
      echo publish >> calls
      [[ "$#" = 7 && "$2" = ./approved.tgz && "$3" = --registry=https://registry.npmjs.org &&
         "$4" = --access && "$5" = public && "$6" = --provenance && "$7" = --ignore-scripts ]] || exit 98 ;;
    view) if [[ "$3" = versions ]]; then echo "${VERSIONS}"; else echo "${CANARY}"; fi ;;
    install) echo "install $3" >> calls ;;
    run) echo "run $2" >> calls ;;
    *) exit 92 ;;
  esac
}
curl() {
  [[ "$1" = -sS && "$2" = -o ]] || exit 93
  if [[ "${PROBE}" = publication ]]; then
    [[ $# = 8 && "$4" = -w && "$5" = '%{http_code}' && "$6" = --max-time && "$7" = 10 ]] || exit 93
    local key body root=https://registry.npmjs.org
    case "$8" in
      "$root/$NAME/$VERSION") key=version; body="$META" ;;
      "$root/$NAME/latest") key=latest; body="${LATEST-$META}" ;;
      "$root/$NAME/-/$NAME-$VERSION.tgz") key=archive; body="${BYTES-abc}" ;;
      "$root/-/npm/v1/attestations/$NAME@$VERSION") key=proof; body='{"attestations":[]}' ;;
      *) exit 93 ;;
    esac
    if [[ "$DELAY" = "$key" ]] && ! grep -Fxq "$key" lookups; then
      echo "$key" >> lookups
      if [[ -z "$STALE" ]]; then echo 404; return; fi
      body="$STALE"
    fi
    printf '%s' "$body" > "$3"
    echo "${STATUS:-200}"
    return "${CURL_STATUS:-0}"
  fi
  printf '%s' "${META}" > "$3"
  echo "${STATUS}"
}
sleep() {
  [[ "$PROBE" = publication && "$*" = 10 ]] || exit 97
  echo wait >> lookups
  [[ $(grep -cx wait lookups) -le 24 ]] || exit 97
}
gh() {
  case "$2" in
    */releases\?per_page=100)
      [[ "$#" = 4 && "$3" = --paginate && "$4" = --slurp ]] || exit 94
      echo "${PAGES}"
      return "${GH_STATUS:-0}" ;;
    */git/refs)
      echo tag >> calls
      [[ "${TAG_CREATE}" = success ]] ;;
    */git/ref/tags/*)
      echo read >> lookups
      if [[ "${REF}" = moved && "$(<lookups)" != read ]]; then echo "commit bbb"; elif [[ "${REF}" = moved ]]; then echo "commit ${COMMIT}"; else echo "${REF}"; fi ;;
    */git/tags/*) echo "${PEELED}" ;;
    */releases/tags/*)
      if [[ "${BY_TAG}" = absent && "$(<calls)" != *release* ]]; then
        echo 'gh: Not Found (HTTP 404)' >&2
        return 1
      fi
      echo "${PUBLIC}" ;;
    */releases/latest) echo "${LATEST}" ;;
    create)
      [[ "$*" = *--verify-tag* && "$*" = *--latest* ]] || exit 95
      echo release >> calls ;;
    *) exit 96 ;;
  esac
}
readonly -f gh npm curl sleep

if [[ -n "${NODE_RUNTIME}" ]]; then
  node() {
    case "$*" in
      --version) echo "${NODE_RUNTIME}" ;;
      'node_modules/vitest/vitest.mjs run --config vitest.integration.config.ts')
        echo integration >> calls
        return "${INTEGRATION_STATUS:-0}" ;;
      *) exit 97 ;;
    esac
  }
  readonly -f node
fi
