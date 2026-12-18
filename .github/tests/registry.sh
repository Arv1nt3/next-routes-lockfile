# Production jq receives the complete JSON value even when an entry is bad.
echo '{"devDependencies":{"next":"16.4.6"}}' > package.json
check list 0 "" 'VERSIONS=["16.2.0","16.4.6"]'
for versions in '["16.2.0"]' '[16,"16.4.6"]' '{"x":"16.4.6"}' '["16.4.6","16.2.0\nbad"]'; do
  check list 5 "" "VERSIONS=${versions}"
done
mkdir -p node_modules/next
echo '{"version":"16.4.6"}' > node_modules/next/package.json
check lane 0 $'install next@16.4.6\nrun test:integration' NEXT_VERSIONS=16.4.6
check lane 1 'install next@16.4.7' NEXT_VERSIONS=16.4.7
check lane 1 $'install next@16.4.7\ninstall next@16.4.6\nrun test:integration' "NEXT_VERSIONS=16.4.7 16.4.6"
check lane 1 "" NEXT_VERSIONS=canary CANARY=invalid
echo '{"version":"16.6.0-canary.18"}' > node_modules/next/package.json
check lane 0 $'install next@16.6.0-canary.18\nrun test:integration' NEXT_VERSIONS=canary CANARY=16.6.0-canary.18

meta="$(jq -cn --arg digest "${digest}" '{name:"next-routes-lockfile",version:"0.1.0",dist:{integrity:$digest}}')"
check registry 0 "" STATUS=404
test "$(<output)" = state=absent
check registry 0 "" STATUS=200 "META=${meta}"
test "$(<output)" = state=present
check registry 1 "" STATUS=200 META=
check registry 1 "" STATUS=200 "META=${meta}${meta}"
check registry 1 "" STATUS=200 "META=${meta/sha512-/sha256-}"
check registry 1 "" STATUS=503
check publish 0 publish STATE=absent TARBALL=./approved.tgz
check publish 0 "" STATE=present TARBALL=./approved.tgz
check publish 1 "" STATE= TARBALL=./approved.tgz

# Publication can become visible before latest, the archive or its proof.
probe=(PROBE=publication "META=${meta}")
check bytes 0 "" "${probe[@]}"
test ! -s lookups
test "$(<published.tgz)" = abc
test "$(<attestations.json)" = '{"attestations":[]}'
for endpoint in version latest archive proof; do
  check bytes 0 "" "${probe[@]}" "DELAY=${endpoint}"
  test "$(<lookups)" = "${endpoint}"$'\nwait'
done
old="${meta/0.1.0/0.0.0}"
check bytes 0 "" "${probe[@]}" DELAY=latest "STALE=${old}"
test "$(<lookups)" = $'latest\nwait'
check bytes 1 "" "${probe[@]}" DELAY=version "LATEST=${old}"
test "$(grep -cx wait lookups)" = 24
grep -Fq 'Still waiting for next-routes-lockfile/latest' log
for pending in STATUS=404 "LATEST=${old}"; do
  check bytes 1 "" "${probe[@]}" "${pending}"
  test "$(grep -cx wait lookups)" = 24
  grep -Fq 'Re-run failed jobs' log
done
for invalid in STATUS=403 STATUS=503 META= "META=${meta}${meta}" "META=${old}" \
  "META=${meta/sha512-/sha256-}" "LATEST=${meta/0.1.0/0.2.0}" "LATEST=${meta/sha512-/sha256-}" \
  "LATEST=${old/next-routes-lockfile/another}" "LATEST=${old/sha512-/sha256-}" BYTES=bad; do
  check bytes 1 "" "${probe[@]}" "${invalid}"
  test ! -s lookups
done
check bytes 28 "" "${probe[@]}" CURL_STATUS=28
test ! -s lookups

mkdir package source source/package
echo '{"name":"next-routes-lockfile","version":"0.1.0"}' > source/package/package.json
archive=package/next-routes-lockfile-0.1.0.tgz
check file 1 ""
tar -czf "${archive}" -C source package
packed="sha512-$(openssl dgst -sha512 -binary "${archive}" | base64 --wrap=0)"
check file 0 "" "PACKED=${packed}" "APPROVED=${packed}"
check file 1 "" "PACKED=${packed}"
check file 1 "" "APPROVED=${packed}"
touch package/.other
check file 1 "" "PACKED=${packed}" "APPROVED=${packed}"
