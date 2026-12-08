import { describe, expect, it, vi } from "vitest";
import { VERSION } from "./version.js";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Named in package.json, and in the job of CI that runs the package on it.
const OLDEST_NODE = "22.12.0";

describe("the version", () => {
  it("is the version of the package", async () => {
    expect.hasAssertions();

    const manifestFile = path.resolve(
      import.meta.dirname,
      "../../package.json",
    );
    const manifest: unknown = JSON.parse(
      await fs.readFile(manifestFile, "utf8"),
    );

    expect(manifest).toMatchObject({ version: VERSION });
  });

  it("is the version that the action runs", async () => {
    expect.hasAssertions();

    const actionFile = path.resolve(import.meta.dirname, "../../action.yml");

    await expect(fs.readFile(actionFile, "utf8")).resolves.toContain(
      `\n    default: next-routes-lockfile@${VERSION}\n`,
    );
  });

  it("runs on the oldest Node.js that CI runs it on", async () => {
    expect.hasAssertions();

    const manifestFile = path.resolve(
      import.meta.dirname,
      "../../package.json",
    );
    const workflowFile = path.resolve(
      import.meta.dirname,
      "../../.github/workflows/ci.yml",
    );
    const manifest: unknown = JSON.parse(
      await fs.readFile(manifestFile, "utf8"),
    );

    expect(manifest).toMatchObject({ engines: { node: `>=${OLDEST_NODE}` } });
    await expect(fs.readFile(workflowFile, "utf8")).resolves.toContain(
      `\n          node-version: ${OLDEST_NODE}\n`,
    );
  });

  it("is the version of the action in the example of the README", async () => {
    expect.hasAssertions();

    const readmeFile = path.resolve(import.meta.dirname, "../../README.md");

    await expect(fs.readFile(readmeFile, "utf8")).resolves.toContain(
      `\n      - uses: Arv1nt3/next-routes-lockfile@v${VERSION}\n`,
    );
  });
});
