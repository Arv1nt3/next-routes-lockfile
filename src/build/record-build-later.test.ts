import { describe, expect, it, vi } from "vitest";
import { ADAPTER_URL } from "../shared/links.js";
import { PRICING } from "../report/report.fixtures.js";
import type { RunBuild } from "./run-build.js";
import { SNAPSHOT_FILE_VARIABLE } from "../shared/environment.js";
import { buildFingerprint } from "../shared/build-identity.js";
import fs from "node:fs/promises";
import path from "node:path";
import { record } from "./recorded-build.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const ID = "build-1";
const MANIFEST = "prerender-manifest.json";
const LOCK = serializeLockfile([PRICING]);

interface Left {
  readonly finalId?: string;
  readonly manifest?: string;
  readonly replace?: Readonly<Record<string, unknown>>;
  readonly raw?: string;
}

const finish = async (distDir: string, left: Left): Promise<void> => {
  const prerender = path.join(distDir, MANIFEST);
  if (left.finalId !== undefined) {
    await fs.writeFile(path.join(distDir, "BUILD_ID"), left.finalId);
  }
  await (left.manifest === undefined
    ? fs.rm(prerender)
    : fs.writeFile(prerender, left.manifest));
};

const buildThatLeaves =
  (left: Left): RunBuild =>
  async (_command, environment) => {
    const file = String(environment[SNAPSHOT_FILE_VARIABLE]);
    const distDir = path.dirname(file);
    const prerender = path.join(distDir, MANIFEST);
    await fs.writeFile(prerender, "{}");
    const fingerprint = await buildFingerprint(distDir);
    const note = {
      buildId: ID,
      distDir,
      fingerprint,
      lockfile: LOCK,
      shells: [],
      ...left.replace,
    };
    await fs.writeFile(file, left.raw ?? JSON.stringify(note));
    await finish(distDir, left);
    return 0;
  };

const SAME = { finalId: ID, manifest: "{}" };
const INVALID: readonly (readonly [string, Left])[] = [
  ["the build directory holds no ID", { manifest: "{}" }],
  ["the build left no note", { ...SAME, raw: LOCK }],
  ["the note has another shape", { ...SAME, raw: "null" }],
  ["the note names no ID", { ...SAME, replace: { buildId: undefined } }],
  ["the ID is empty", { ...SAME, finalId: "", replace: { buildId: "" } }],
  ["the ID gained a newline", { ...SAME, finalId: `${ID}\n` }],
  ["the note names no folder", { ...SAME, replace: { distDir: undefined } }],
  ["the folder is relative", { ...SAME, replace: { distDir: "." } }],
  ["the note has no lockfile", { ...SAME, replace: { lockfile: undefined } }],
  [
    "the ID and note ID are both missing",
    { manifest: "{}", replace: { buildId: undefined } },
  ],
  [
    "the digest and required manifest are both missing",
    { finalId: ID, replace: { fingerprint: undefined } },
  ],
  ["the shell list is missing", { ...SAME, replace: { shells: undefined } }],
  ["the shell list is invalid", { ...SAME, replace: { shells: false } }],
  ["the digest is missing", { ...SAME, replace: { fingerprint: undefined } }],
  ["the manifest disappeared", { finalId: ID }],
  [
    "the ID was reused for changed routes",
    { ...SAME, manifest: '{"routes":{}}' },
  ],
];

describe("recordBuild and the identity of the finished build", () => {
  it("accepts a recording from the same build", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatLeaves(SAME));

    expect(attempt).toStrictEqual({ ok: true, value: { routes: [PRICING] } });
  });

  it("explains a changed ID without guessing its cause", async () => {
    expect.hasAssertions();

    const { attempt } = await record(
      buildThatLeaves({ ...SAME, finalId: "build-2" }),
    );

    expect(attempt).toStrictEqual({
      failure: {
        detail: `The recording, BUILD_ID, route manifests or prerendered shells are missing or no longer match. A build step may have replaced or moved the output. Build the app once and keep its build directory in place. If the project sets \`adapterPath\`, wrap its adapter with \`withRoutesLockfile\` first (see ${ADAPTER_URL}). In the app folder, make sure the same verified CLI version or archive is installed locally. Then run \`./node_modules/.bin/next-routes-lockfile check\`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run \`yarn next-routes-lockfile check\` if no script has that name.`,
        headline:
          "The recorded routes could not be verified against the finished build.",
      },
      ok: false,
    });
  });

  it.each(INVALID)("rejects a snapshot if %s", async (_case, left) => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatLeaves(left));

    expect(attempt.ok).toBe(false);
  });

  it("reports the adapter failure from the same file", async () => {
    expect.hasAssertions();

    const { attempt } = await record(
      buildThatLeaves({ ...SAME, replace: { failure: "cannot read routes" } }),
    );

    expect(attempt).toMatchObject({
      failure: { evidence: "    cannot read routes" },
      ok: false,
    });
  });
});
