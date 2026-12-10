import { describe, expect, it, vi } from "vitest";
import {
  inputsOf,
  mappingOf,
  readRepositoryFile,
  readYamlFile,
  stepsOf,
} from "./workflow-files.fixtures.js";
import type { Mapping } from "./workflow-files.fixtures.js";
import assert from "node:assert/strict";

vi.setConfig({ testTimeout: 5000 });

const CI = ".github/workflows/ci.yml";
const JOB = "oldest-node";
// The last item of a list, for `at`.
const LAST = -1;
// Named in package.json, and in the env of the job of CI that runs the
// package on it.
const OLDEST_NODE = "22.12.0";
// What the job hands setup-node: the version in its own env, so that the
// check below compares with the same text.
const FROM_ENV = /^\$\{\{ *env\.OLDEST_NODE *\}\}$/u;
// The step that runs the integration tests names their config.
const INTEGRATION_CONFIG = "vitest.integration.config.ts";
// The line of that step that stops it before the tests start when another
// Node.js runs them, such as the newer one of the build when the step that
// sets up the oldest did not run.
const NODE_CHECK =
  /^ *if \[ "\$\{running\}" != "v\$\{OLDEST_NODE\}" \]; then$/mu;

const jobOf = (workflow: Mapping): Mapping =>
  mappingOf(mappingOf(workflow["jobs"], "jobs")[JOB], JOB);

const isSetupNode = (step: Mapping): boolean => {
  const { uses } = step;
  return typeof uses === "string" && uses.startsWith("actions/setup-node@");
};

const runsIntegrationTests = (step: Mapping): boolean => {
  const { run } = step;
  return typeof run === "string" && run.includes(INTEGRATION_CONFIG);
};

// A job or a step that may not run, or whose failure fails nothing.
const mayNotCount = (part: Mapping): boolean =>
  "if" in part || "continue-on-error" in part;

const scriptOf = (step: Mapping | undefined): string => {
  const script = step?.["run"];
  assert.ok(typeof script === "string", "No step runs the integration tests.");
  return script;
};

describe("the job of CI on the oldest Node.js", () => {
  it("names the oldest release that package.json allows", async () => {
    expect.hasAssertions();

    const [manifest, ci] = await Promise.all([
      readRepositoryFile("package.json"),
      readYamlFile(CI),
    ]);

    expect(JSON.parse(manifest)).toMatchObject({
      engines: { node: `>=${OLDEST_NODE}` },
    });
    expect(jobOf(ci)).toMatchObject({
      env: { OLDEST_NODE },
      name: `Node.js ${OLDEST_NODE}`,
    });
  });

  it("sets it up last before the integration tests, which check it", async () => {
    expect.hasAssertions();

    const job = jobOf(await readYamlFile(CI));
    const steps = stepsOf({ jobs: { [JOB]: job } });
    const tests = steps.findIndex((step) => runsIntegrationTests(step));
    const script = scriptOf(steps[tests]);
    const versions = steps
      .slice(0, tests)
      .filter((step) => isSetupNode(step))
      .map((step) => inputsOf(step)["node-version"]);

    expect(versions.at(LAST)).toMatch(FROM_ENV);
    expect([job, ...steps].filter((part) => mayNotCount(part))).toStrictEqual(
      [],
    );
    expect(script).toMatch(NODE_CHECK);
    expect(script.search(NODE_CHECK)).toBeLessThan(
      script.indexOf(INTEGRATION_CONFIG),
    );
  });

  it("is one of the checks that a change needs", async () => {
    expect.hasAssertions();

    const ci = await readYamlFile(CI);
    const jobs = mappingOf(ci["jobs"], "jobs");

    expect(mappingOf(jobs["required"], "required")["needs"]).toContain(JOB);
  });
});
