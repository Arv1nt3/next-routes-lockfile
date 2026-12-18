# Only pr-ci has a reviewer marker. A missing or unknown gate must fail closed.
check authorize 0 "" GITHUB_EVENT_NAME=pull_request GATE=pr-ci REVIEW=required
check authorize 1 "" GITHUB_EVENT_NAME=pull_request GATE=pr-ci REVIEW=
check authorize 1 "" GITHUB_EVENT_NAME=pull_request GATE=pr-ci REVIEW=other
check authorize 1 "" GITHUB_EVENT_NAME=pull_request REVIEW=required
check authorize 1 "" GITHUB_EVENT_NAME=pull_request GATE=other REVIEW=required
for event in pull_request push schedule workflow_dispatch workflow_call; do
  check authorize 0 "" "GITHUB_EVENT_NAME=${event}" GATE=ci-automatic
done
check authorize 1 "" GITHUB_EVENT_NAME=pull_request_target GATE=ci-automatic
check authorize 1 "" GITHUB_EVENT_NAME=push GATE=pr-ci REVIEW=required

check owner 0 ""
for value in GITHUB_ACTOR GITHUB_ACTOR_ID GITHUB_TRIGGERING_ACTOR GITHUB_WORKFLOW_SHA \
  GITHUB_REPOSITORY_ID GITHUB_REPOSITORY_OWNER_ID GITHUB_WORKFLOW_REF GITHUB_REF COMMIT APPROVED; do
  check owner 1 "" "${value}=other"
done
