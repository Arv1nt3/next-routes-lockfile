import { describe, expect, it, vi } from "vitest";
import {
  mappingOf,
  readYamlFile,
  stepsOf,
  usesIn,
} from "./workflow-files.fixtures.js";
import type { Mapping } from "./workflow-files.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const RELEASE = ".github/workflows/release.yml";
const CI = ".github/workflows/ci.yml";
const FULL = ".github/workflows/full.yml";
const LABELER = ".github/workflows/labeler.yml";
const TITLE = ".github/workflows/title.yml";
const PACK = ".github/workflows/pack.yml";
const VERIFY = ".github/workflows/verify.yml";
const ACTION = ".github/workflows/action.yml";
const OWNER =
  "github.actor_id == '33637531' && github.triggering_actor == 'Arv1nt3' && github.ref == 'refs/heads/main'";
const APPROVAL = [
  "GITHUB_ACTOR_ID",
  "GITHUB_TRIGGERING_ACTOR",
  "GITHUB_REPOSITORY_OWNER_ID",
  "GITHUB_REPOSITORY_ID",
  "GITHUB_WORKFLOW_REF",
  "GITHUB_WORKFLOW_SHA",
  "GITHUB_SHA",
  "COMMIT",
  "APPROVED",
];
const PIN = /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/u;

const jobsOf = (workflow: Mapping): Mapping =>
  mappingOf(workflow["jobs"], "jobs");
const stepsIn = (workflow: Mapping, name: string): Mapping[] =>
  stepsOf({ jobs: { [name]: jobsOf(workflow)[name] } });

describe("the release permissions", () => {
  it("binds dispatch to an approved commit and digest and serializes releases", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(RELEASE);

    expect(workflow["permissions"]).toStrictEqual({});
    expect(workflow["on"]).toMatchObject({
      workflow_dispatch: {
        inputs: {
          commit: { required: true, type: "string" },
          integrity: { required: true, type: "string" },
        },
      },
    });
    expect(workflow["concurrency"]).toStrictEqual({
      "cancel-in-progress": false,
      group: `release-\${{ github.actor_id == '33637531' && github.actor == 'Arv1nt3' && github.triggering_actor == 'Arv1nt3' && 'owner' || github.run_id }}`,
    });
  });

  it("requires the full CI workflow and separates publishing and release writes", async () => {
    expect.hasAssertions();

    const jobs = jobsOf(await readYamlFile(RELEASE));

    expect(jobs).toMatchObject({
      ci: { needs: "guard", uses: "./.github/workflows/ci.yml" },
      pack: { needs: ["guard", "ci"] },
      publish: { environment: "npm", if: OWNER, needs: ["guard", "pack"] },
      release: { if: OWNER, needs: ["guard", "verify"] },
      verify: { needs: ["guard", "publish"] },
    });

    const permissions = Object.fromEntries(
      Object.entries(jobs).map(([name, value]: readonly [string, unknown]) => [
        name,
        mappingOf(value, name)["permissions"],
      ]),
    );

    expect(permissions).toStrictEqual({
      ci: { contents: "read" },
      complete: {},
      guard: { contents: "read" },
      pack: { contents: "read" },
      publish: { "id-token": "write" },
      release: { contents: "write" },
      verify: {},
    });
  });
});

const fileOf = (name: string): string => {
  if (name === "pack") {
    return PACK;
  }
  return name === "verify" ? VERIFY : RELEASE;
};

describe("each release attempt", () => {
  it.each(["guard", "pack", "publish", "verify", "release", "complete"])(
    "checks the original owner, rerunner and inputs first in %s",
    async (name) => {
      expect.hasAssertions();

      const workflow = await readYamlFile(RELEASE);
      const [first] = stepsIn(await readYamlFile(fileOf(name)), name);
      const [guard] = stepsIn(workflow, "guard");

      expect(first).toStrictEqual(guard);
      expect(
        APPROVAL.filter((term) => !String(first?.["run"]).includes(term)),
      ).toStrictEqual([]);
      expect(first).not.toHaveProperty("if");
      expect(first).not.toHaveProperty("continue-on-error");
    },
  );

  it.each(["publish", "verify", "release"])(
    "runs %s on a hosted runner without checking out source",
    async (name) => {
      expect.hasAssertions();

      const workflow = await readYamlFile(fileOf(name));
      const steps = stepsIn(workflow, name);
      const actions = usesIn(steps);

      expect(jobsOf(workflow)[name]).toMatchObject({
        "runs-on": "ubuntu-latest",
      });
      expect(
        actions.filter(
          (action) =>
            !/^actions\/(?:setup-node|download-artifact)@/u.test(action),
        ),
      ).toStrictEqual([]);
      expect(steps.filter((step) => "continue-on-error" in step)).toStrictEqual(
        [],
      );
    },
  );
});

describe("the publication archive", () => {
  it("downloads by the exact uploaded artifact ID and checks it against the reviewed digest", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(RELEASE);
    const steps = stepsIn(workflow, "publish");
    const download = steps.find((step) =>
      String(step["uses"]).startsWith("actions/download-artifact@"),
    );

    expect(jobsOf(await readYamlFile(PACK))["pack"]).toMatchObject({
      outputs: { artifact: `\${{ steps.upload.outputs.artifact-id }}` },
    });
    expect(download).toMatchObject({
      with: { "artifact-ids": `\${{ needs.pack.outputs.artifact }}` },
    });
    expect(steps.find((step) => step["id"] === "file")?.["run"]).toContain(
      "APPROVED",
    );
  });
});

describe("the public checks", () => {
  it.each([CI, FULL, LABELER, TITLE, RELEASE, PACK, VERIFY, ACTION])(
    "pins every external action in %s",
    async (file) => {
      expect.hasAssertions();

      const workflow = await readYamlFile(file);
      const actions = usesIn(workflow).filter(
        (action) => !action.startsWith("./"),
      );

      expect(actions.filter((action) => !PIN.test(action))).toStrictEqual([]);
      expect(
        stepsOf(workflow)
          .filter((step) =>
            String(step["uses"]).startsWith("actions/checkout@"),
          )
          .filter(
            (step) =>
              mappingOf(step["with"], "checkout")["persist-credentials"] !==
              false,
          ),
      ).toStrictEqual([]);
    },
  );

  it("requires every upstream job, including skipped and cancelled results", async () => {
    expect.hasAssertions();

    const workflow = await readYamlFile(FULL);
    const jobs = jobsOf(workflow);
    const names = Object.keys(jobs).filter((name) => name !== "required");
    const [check] = stepsIn(workflow, "required");

    expect(jobs["required"]).toMatchObject({
      if: "always()",
      name: "Full CI result",
      needs: names,
    });
    expect(check?.["run"]).toContain(
      `test "\${RESULTS}" = "${names.map(() => "success").join(" ")}"`,
    );
  });
});

describe("the composite action credentials", () => {
  it("keeps the reporting token out of installation and removes the ambient fallback", async () => {
    expect.hasAssertions();

    const action = await readYamlFile("action.yml");
    const steps = stepsOf({ jobs: { action: action["runs"] } });
    const [install, check] = steps;

    expect(install).toMatchObject({
      env: { GITHUB_TOKEN: "", NEXT_ROUTES_LOCKFILE_TOKEN: "" },
      id: "install",
    });
    expect(install?.["run"]).toContain(
      "unset GITHUB_TOKEN NEXT_ROUTES_LOCKFILE_TOKEN",
    );
    expect(check).toMatchObject({
      env: {
        GITHUB_TOKEN: "",
        NEXT_ROUTES_LOCKFILE_ACTION: `\${{ steps.install.outputs.source }}`,
      },
      id: "check",
    });
  });
});
