# Simulate the published endpoint returning 404 even when a draft exists on
# page two of an owner-visible release listing.
published='{"tag_name":"v0.1.0","draft":false,"prerelease":false}'
pages='[[],[{"tag_name":"v0.1.0","draft":true}]]'
release=("REF=commit ${sha}" "PUBLIC=${published}" "LATEST=${published}" BY_TAG=absent TAG_CREATE=success 'PAGES=[[]]')
check release 1 "" "${release[@]}" "PAGES=${pages}"
check release 1 "" "${release[@]}" PAGES=
check release 0 $'tag\nrelease' "${release[@]}"
check release 0 $'tag\nrelease' "${release[@]}" TAG_CREATE=lost
check release 0 tag "${release[@]}" TAG_CREATE=lost BY_TAG=present
check release 1 tag "${release[@]}" "REF=commit bbb"
check release 1 tag "${release[@]}" REF=moved
extra="commit ${sha}"$'\ncommit bbb'
check release 1 tag "${release[@]}" "REF=${extra}"
check release 1 tag "${release[@]}" "REF=tag ${sha}" "PEELED=${extra}"
check release 1 tag "${release[@]}" "REF=tag ${sha}"$'\ncommit bbb' "PEELED=commit ${sha}"
check release 0 $'tag\nrelease' "${release[@]}" "REF=tag ${sha}" "PEELED=commit ${sha}"
check release 1 $'tag\nrelease' "${release[@]}" LATEST='{}'

# The stub supplies the verified identity for policy tests. It cannot grant
# access to the registry and does not stand in for hosted signature evidence.
mkdir -p modules/npm/node_modules/sigstore
echo '{"attestations":[{"predicateType":"https://slsa.dev/provenance/v1","bundle":{}}]}' > attestations.json
cat > modules/npm/node_modules/sigstore/index.js <<'NODE'
const assert = require("node:assert/strict");
exports.verify = async (bundle, policy) => {
  const env = process.env;
  const test = env.CASE;
  const repo = "https://github.com/" + env.GITHUB_REPOSITORY;
  const commit = env.COMMIT;
  const invocation = repo + "/actions/runs/123/attempts/1";
  assert.equal(policy.certificateIssuer, "https://token.actions.githubusercontent.com");
  assert.equal(policy.certificateIdentityURI, "^https://github\\.com/Arv1nt3/next-routes-lockfile/\\.github/workflows/release\\.yml@refs/heads/main$");
  assert.ok(new RegExp(policy.certificateIdentityURI).test("https://github.com/" + env.GITHUB_WORKFLOW_REF));
  assert.equal(policy.ctLogThreshold, 1);
  assert.equal(policy.tlogThreshold, 1);
  assert.notEqual(test, "unsigned");
  const subject = {name:"pkg:npm/next-routes-lockfile@0.1.0", digest:{sha512:Buffer.from(env.APPROVED.slice(7),"base64").toString("hex")}};
  if (test === "subject") subject.name = "pkg:npm/unrelated@0.1.0";
  if (test === "digest") subject.digest.sha512 = "0000";
  const statement = {
    _type:"https://in-toto.io/Statement/v1", subject:[subject], predicateType:"https://slsa.dev/provenance/v1",
    predicate:{
      buildDefinition:{
        buildType:"https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
        externalParameters:{workflow:{repository:repo, path:".github/workflows/release.yml", ref:"refs/heads/main"}},
        internalParameters:{github:{event_name:"workflow_dispatch",repository_id:env.GITHUB_REPOSITORY_ID,repository_owner_id:env.GITHUB_REPOSITORY_OWNER_ID}},
        resolvedDependencies:[{uri:"git+"+repo+"@refs/heads/main",digest:{gitCommit:test === "commit" ? "wrong" : commit}}]
      },
      runDetails:{builder:{id:"https://github.com/actions/runner/github-hosted"},metadata:{invocationId:test === "run" ? invocation.replace("/123/", "/456/") : invocation}}
    }
  };
  bundle.dsseEnvelope = {payloadType:"application/vnd.in-toto+json",payload:Buffer.from(JSON.stringify(statement)).toString("base64")};
  const claims = {10:commit,11:"github-hosted",12:repo,13:commit,14:"refs/heads/main",15:env.GITHUB_REPOSITORY_ID,17:env.GITHUB_REPOSITORY_OWNER_ID,19:commit,20:"workflow_dispatch",21:invocation,22:"public",23:"npm"};
  const oids = Object.entries(claims).map(([field,text])=>{
    const value = Buffer.from(field === test ? "different" : text);
    return {oid:{id:[1,3,6,1,4,1,57264,1,Number(field)]},value:Buffer.concat([Buffer.from([12,value.length]),value])};
  });
  if (test === "duplicate") oids.push(oids[0]);
  if (test === "missing") oids.pop();
  return {identity:{oids}};
};
NODE
check verify 0 "" CASE=matching
for conflict in unsigned subject digest commit run missing duplicate 10 11 12 13 14 15 17 19 20 21 22 23; do
  check verify 1 "" "CASE=${conflict}"
done
