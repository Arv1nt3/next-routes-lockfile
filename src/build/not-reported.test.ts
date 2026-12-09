import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import { notReported } from "./not-reported.js";
import { otherBuildsFileOf } from "../shared/environment.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");
const WEB = path.join(CWD, "apps", "web");
const HEADLINE = "The build finished without reporting its routes.";

// What the adapter leaves behind when the build command builds `folders` and
// none of them is the app the run asked about.
const snapshotBeside = async (folders: readonly string[]): Promise<string> => {
  const snapshotFile = path.join(await makeTempDir(), "routes.lock");
  await fs.writeFile(
    otherBuildsFileOf(snapshotFile),
    folders.map((folder) => `${JSON.stringify(folder)}\n`).join(""),
  );
  return snapshotFile;
};

const builtOthers = (place: string, names: readonly string[]): string =>
  [
    `This command looked for the app in ${place}, and the build command built:`,
    names.map((name) => `    ${name}`).join("\n"),
    `To record the routes of an app in that list, give its folder with \`--dir\`. To record the app in ${place}, give a build command that builds it.`,
  ].join("\n\n");

describe("notReported for a build that left nothing behind", () => {
  it("lists what usually keeps a build from reporting", async () => {
    expect.hasAssertions();

    const snapshotFile = path.join(await makeTempDir(), "routes.lock");
    const attempt = await notReported(snapshotFile, {
      cwd: CWD,
      projectDir: CWD,
    });

    expect(attempt).toMatchObject({
      failure: { headline: HEADLINE },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain("withRoutesLockfile");
    expect(JSON.stringify(attempt)).toContain(
      String.raw`\"env\": [\"NEXT_ADAPTER_PATH\", \"NEXT_ROUTES_LOCKFILE_*\"]`,
    );
    expect(JSON.stringify(attempt)).toContain("on another machine");
    expect(JSON.stringify(attempt)).toContain(
      "runs next-routes-lockfile itself",
    );
  });

  it("lists the usual causes when the note of other builds names no folder", async () => {
    expect.hasAssertions();

    const snapshotFile = await snapshotBeside([]);
    await fs.appendFile(otherBuildsFileOf(snapshotFile), '"/cut\n');
    const attempt = await notReported(snapshotFile, {
      cwd: CWD,
      projectDir: CWD,
    });

    expect(JSON.stringify(attempt)).toContain("withRoutesLockfile");
    expect(JSON.stringify(attempt)).not.toContain("the build command built");
  });
});

describe("notReported for a build of other apps", () => {
  it("names the app that a command at the root of a monorepo built", async () => {
    expect.hasAssertions();

    const snapshotFile = await snapshotBeside([WEB]);

    await expect(
      notReported(snapshotFile, { cwd: CWD, projectDir: CWD }),
    ).resolves.toStrictEqual({
      failure: {
        detail: builtOthers("the current folder", ["apps/web"]),
        headline: HEADLINE,
      },
      ok: false,
    });
  });

  it("names every app once, from where the person is", async () => {
    expect.hasAssertions();

    const docs = path.join(CWD, "apps", "docs");
    // A folder may be named like the way up, and still lies here.
    const dotted = path.join(CWD, "..data");
    const snapshotFile = await snapshotBeside([docs, dotted, docs, CWD]);

    await expect(
      notReported(snapshotFile, { cwd: CWD, projectDir: WEB }),
    ).resolves.toStrictEqual({
      failure: {
        detail: builtOthers("`apps/web`", ["apps/docs", "..data", "."]),
        headline: HEADLINE,
      },
      ok: false,
    });
  });

  it("names a folder that lies elsewhere in full", async () => {
    expect.hasAssertions();

    const elsewhere = path.resolve("other", "site");
    const above = path.dirname(CWD);
    const snapshotFile = await snapshotBeside([elsewhere]);

    await expect(
      notReported(snapshotFile, { cwd: CWD, projectDir: above }),
    ).resolves.toStrictEqual({
      failure: {
        detail: builtOthers(`\`${above}\``, [elsewhere]),
        headline: HEADLINE,
      },
      ok: false,
    });
  });
});

describe("notReported for a folder with a line break in its name", () => {
  it("names that folder once, in quotes that show the line break", async () => {
    expect.hasAssertions();

    const snapshotFile = await snapshotBeside([path.join(CWD, "two\nlines")]);

    await expect(
      notReported(snapshotFile, { cwd: CWD, projectDir: WEB }),
    ).resolves.toMatchObject({
      failure: {
        detail: builtOthers("`apps/web`", [String.raw`"two\nlines"`]),
      },
    });
  });

  // The adapter writes the absolute path that Next.js gives it.
  it("passes over a line that names no folder", async () => {
    expect.hasAssertions();

    const snapshotFile = await snapshotBeside([WEB, "", "apps/docs"]);
    await fs.appendFile(otherBuildsFileOf(snapshotFile), "42\nnot json\n");

    await expect(
      notReported(snapshotFile, { cwd: CWD, projectDir: CWD }),
    ).resolves.toMatchObject({
      failure: { detail: builtOthers("the current folder", ["apps/web"]) },
    });
  });
});

describe("notReported for a report that ends up in Markdown", () => {
  it("keeps a folder named with backticks in one code span", async () => {
    expect.hasAssertions();

    const snapshotFile = await snapshotBeside([WEB]);
    const asked = { cwd: CWD, projectDir: path.join(CWD, "a``b`") };

    await expect(notReported(snapshotFile, asked)).resolves.toMatchObject({
      failure: {
        detail: builtOthers("``` a``b` ```", ["apps/web"]),
      },
    });
  });
});
