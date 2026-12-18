import { describe, expect, it, vi } from "vitest";
import {
  mappingOf,
  readRepositoryFile,
  readYamlFile,
  stepsOf,
} from "./workflow-files.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const RELEASE = ".github/workflows/release.yml";
const CI = ".github/workflows/full.yml";
const ORDER = ["guard", "ci", "pack", "publish", "verify", "release"];

describe("release completion", () => {
  it("always checks every dependency and reauthorizes this attempt", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(RELEASE);
    const jobs = mappingOf(workflow["jobs"], "jobs");
    const [authorize, result] = stepsOf({
      jobs: { complete: jobs["complete"] },
    });

    expect(jobs["complete"]).toMatchObject({
      if: "always()",
      needs: ORDER,
      permissions: {},
    });
    expect(authorize?.["run"]).toContain("GITHUB_TRIGGERING_ACTOR");
    expect(result?.["run"]).toContain("success");
  });

  it("checks drafts with a push-capable identity before either write", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(RELEASE);
    const jobs = mappingOf(workflow["jobs"], "jobs");
    const order = stepsOf({ jobs: { release: jobs["release"] } })
      .map((step) => step["run"])
      .join("\n");

    expect(order).toContain("--paginate --slurp");
    expect(order.indexOf("--paginate --slurp")).toBeLessThan(
      order.indexOf("/git/refs"),
    );
  });

  it("keeps all sensitive writes inside the protected release workflow", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(RELEASE);
    const jobs = mappingOf(workflow["jobs"], "jobs");

    expect(jobs).toMatchObject({
      pack: { uses: "./.github/workflows/pack.yml" },
      verify: { uses: "./.github/workflows/verify.yml" },
    });
  });
});

const LAST_STEP = -1;
const PINNED = "matrix.node == ''";
const MUTATION = "npm run test:mutation";

describe("the workflow control tests", () => {
  it("requires the Linux workflow regression controls alongside the pinned gate", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(CI);
    const jobs = mappingOf(workflow["jobs"], "jobs");
    const steps = stepsOf({ jobs: { check: jobs["check"] } });

    expect(jobs["check"]).not.toHaveProperty("if");
    expect(jobs["check"]).not.toHaveProperty("continue-on-error");
    expect(steps).toContainEqual({
      if: PINNED,
      name: "Exercise CI and release controls offline",
      run: "bash --noprofile --norc -eo pipefail .github/tests/workflows.sh",
    });
  });

  it("splits only the mutation command out of the local gate", async () => {
    expect.hasAssertions();

    const manifest = await readYamlFile("package.json");
    const scripts = mappingOf(manifest["scripts"], "scripts");
    const check = String(scripts["check"]).split(" && ");
    const workflow = await readYamlFile(CI);
    const jobs = mappingOf(workflow["jobs"], "jobs");

    expect(check.filter((command) => command === MUTATION)).toStrictEqual([
      MUTATION,
    ]);
    expect(stepsOf({ jobs: { check: jobs["check"] } })).toContainEqual({
      if: PINNED,
      name: "Check the source and package",
      run: `${check.filter((command) => command !== MUTATION).join("\n")}\n`,
    });
  });
});

describe("mutation sharding", () => {
  it("requires the mutation job to run and block", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(CI);
    const { mutations } = mappingOf(workflow["jobs"], "jobs");

    expect(mutations).not.toHaveProperty("if");
    expect(mutations).not.toHaveProperty("continue-on-error");
    expect(mutations).toMatchObject({ strategy: { "fail-fast": false } });
  });

  it("requires the shard command and propagates failures through tee", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(CI);
    const { mutations } = mappingOf(workflow["jobs"], "jobs");
    const step = stepsOf({ jobs: { mutations } }).at(LAST_STEP);

    expect(step).toMatchObject({
      env: {
        SHARD: `\${{ matrix.shard }}`,
        TOTAL: `\${{ strategy.job-total }}`,
      },
      shell: "bash",
    });
    expect(step?.["run"]).toContain(
      `\n${MUTATION} -- --mutate "$files" 2>&1 | tee "$log"\n`,
    );
    expect(step).not.toHaveProperty("if");
    expect(step).not.toHaveProperty("continue-on-error");
  });
});

describe("same-commit reusable jobs", () => {
  it.each(["pack", "verify"])(
    "passes explicit release inputs to %s",
    async (name) => {
      expect.hasAssertions();

      const caller = await readYamlFile(RELEASE);

      const jobs = mappingOf(caller["jobs"], "jobs");
      const job = mappingOf(jobs[name], name);
      const expected = {
        commit: `\${{ inputs.commit }}`,
        integrity: `\${{ inputs.integrity }}`,
        version: `\${{ needs.guard.outputs.version }}`,
      };

      expect(job["uses"]).toBe(`./.github/workflows/${name}.yml`);
      expect(job["with"]).toMatchObject(expected);
      expect(job).not.toHaveProperty("secrets");
      expect(job).not.toHaveProperty("if");
    },
  );

  it.each(["pack", "verify"])(
    "checks required inputs and permissions for %s",
    async (name) => {
      expect.hasAssertions();

      const called = await readYamlFile(`.github/workflows/${name}.yml`);

      expect(called["permissions"]).toStrictEqual({});
      expect(called["on"]).toMatchObject({
        workflow_call: {
          inputs: {
            commit: { required: true },
            integrity: { required: true },
            version: { required: true },
          },
        },
      });
    },
  );
});

describe("reusable outputs", () => {
  it("keeps the Action test job in required CI and forwards immutable artifact identity", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(CI);
    const jobs = mappingOf(workflow["jobs"], "jobs");
    const pack = await readYamlFile(".github/workflows/pack.yml");

    expect(jobs["action"]).toMatchObject({
      permissions: { contents: "read" },
      uses: "./.github/workflows/action.yml",
    });
    expect(pack["on"]).toMatchObject({
      workflow_call: {
        outputs: {
          artifact: { value: `\${{ jobs.pack.outputs.artifact }}` },
          integrity: { value: `\${{ jobs.pack.outputs.integrity }}` },
        },
      },
    });
  });
});

const CONSUMER = "fixtures/typescript/consumer";
const PACKED_ENV = { TARBALL: `\${{ steps.pack.outputs.tarball }}` };
const STRICT_TYPES = `bash --noprofile --norc -eo pipefail ${CONSUMER}/check.sh`;

describe("the installed package's declarations", () => {
  it.each(["action", "pack"])(
    "checks the same archive with and without Next.js in %s",
    async (name) => {
      expect.hasAssertions();

      const workflow = await readYamlFile(`.github/workflows/${name}.yml`);
      const steps = stepsOf(workflow);
      const original = steps.findIndex((step) =>
        String(step["run"]).includes("node ../typescript/bin/tsc --project ."),
      );
      const strict = steps.findIndex((step) => step["run"] === STRICT_TYPES);
      const action = steps.findIndex((step) => step["uses"] === "./");

      expect(steps[original]).toMatchObject({ env: PACKED_ENV });
      expect(steps[strict]).toStrictEqual({
        env: PACKED_ENV,
        name: "Check the packed declarations without Next.js",
        run: STRICT_TYPES,
        shell: "bash",
      });
      expect(strict).toBeGreaterThan(original);
      expect(action).toBeGreaterThan(strict);
    },
  );

  it("checks declaration bodies with exact optionals and no implicit type packages", async () => {
    expect.hasAssertions();

    const source = await readRepositoryFile(`${CONSUMER}/tsconfig.json`);

    expect(JSON.parse(source)).toMatchObject({
      compilerOptions: {
        exactOptionalPropertyTypes: true,
        lib: ["es2024"],
        module: "nodenext",
        noEmit: true,
        noUncheckedIndexedAccess: true,
        skipLibCheck: false,
        strict: true,
        types: [],
        verbatimModuleSyntax: true,
      },
      files: ["contract.ts"],
    });
  });
});
