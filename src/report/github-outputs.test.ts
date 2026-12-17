import { describe, expect, it, vi } from "vitest";
import { locationOf, publishToGitHub } from "./github.js";
import { MATCH_REPORT } from "./report.fixtures.js";
import { buildThatRecords } from "../build/project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordSystem } from "../cli/system.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const LOCK = "next-routes.lock";
const OLD = "# next-routes-lockfile format 1\n/old static\n";
const COLLISION =
  "The job summary could overwrite the lockfile. Set GITHUB_STEP_SUMMARY to a separate file and run the job again.";

const publish = async (
  directory: string,
  summary: string,
  platform: string = process.platform,
): Promise<string> => {
  const app = recordSystem(directory, buildThatRecords(), {
    GITHUB_STEP_SUMMARY: summary,
  });
  const system = { ...app.system, platform };
  const location = await locationOf(path.join(directory, LOCK), system);
  await publishToGitHub(MATCH_REPORT, location, system);
  return app.errors();
};

const linkedFiles = async (): Promise<{
  file: string;
  folder: string;
  summary: string;
}> => {
  const folder = await makeTempDir();
  const file = path.join(folder, LOCK);
  const summary = path.join(folder, "summary");
  await fs.writeFile(file, OLD);
  await fs.link(file, summary);
  return { file, folder, summary };
};

describe("the summary must leave the lockfile alone", () => {
  it("does not append to the lockfile", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, LOCK);
    await fs.writeFile(file, OLD);

    await expect(publish(folder, file)).resolves.toContain(COLLISION);
    await expect(fs.readFile(file, "utf8")).resolves.toBe(OLD);
  });

  it("does not append to another name for the same file", async () => {
    expect.hasAssertions();

    const { folder, file, summary } = await linkedFiles();
    const stat = vi.spyOn(fs, "stat");
    try {
      await expect(publish(folder, summary)).resolves.toContain(COLLISION);
      expect(stat).toHaveBeenCalledWith(summary, { bigint: true });
      expect(stat).toHaveBeenCalledWith(file, { bigint: true });
    } finally {
      stat.mockRestore();
    }

    await expect(fs.readFile(file, "utf8")).resolves.toBe(OLD);
    await expect(fs.readFile(summary, "utf8")).resolves.toBe(OLD);
  });

  it.each([
    LOCK,
    LOCK.toUpperCase(),
    "next-route\u017F.lock",
    "next-routes.loc\u212A",
    `${LOCK}. `,
    `${LOCK}...`,
    `${LOCK} `,
  ])("does not create a missing lockfile for %s", async (name) => {
    expect.hasAssertions();

    const folder = await makeTempDir();

    await expect(publish(folder, path.join(folder, name))).resolves.toContain(
      COLLISION,
    );
    await expect(fs.readdir(folder)).resolves.toStrictEqual([]);
  });
});

describe("summary file aliases on Windows", () => {
  it.each([`${path.sep}.`, ":summary", "::$DATA", ":summary:$DATA"])(
    "does not create the missing lock through suffix %s",
    async (suffix) => {
      expect.hasAssertions();

      const directory = await makeTempDir();
      const output = path.join(directory, LOCK) + suffix;

      await expect(publish(directory, output, "win32")).resolves.toContain(
        COLLISION,
      );
      await expect(fs.readdir(directory)).resolves.toStrictEqual([]);
    },
  );

  it("recognizes a missing stream even through another link to the lock", async () => {
    expect.hasAssertions();

    const { file, folder, summary } = await linkedFiles();
    const output = `${summary}:report`;

    await expect(publish(folder, output, "win32")).resolves.toContain(
      COLLISION,
    );
    await expect(fs.stat(output)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.readFile(file, "utf8")).resolves.toBe(OLD);
  });
});

describe("independent summary names", () => {
  it("uses the full Windows path when there is no stream", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const output = path.join(directory, "summary");
    const lookup = vi.spyOn(fs, "lstat");
    try {
      await expect(publish(directory, output, "win32")).resolves.toBe("");
      expect(lookup).toHaveBeenCalledWith(output);
    } finally {
      lookup.mockRestore();
    }

    await expect(fs.readFile(output, "utf8")).resolves.toContain(
      "### next-routes-lockfile",
    );
  });

  it("inspects a colon as part of the filename on POSIX", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const output = path.join(directory, "notes:summary");
    const lookup = vi.spyOn(fs, "lstat").mockRejectedValue(new Error("busy"));
    try {
      await expect(publish(directory, output, "linux")).resolves.toContain(
        "Could not write the summary",
      );
      expect(lookup).toHaveBeenCalledWith(output);
    } finally {
      lookup.mockRestore();
    }
  });
});

describe("the summary and the lockfile reached through folder aliases", () => {
  it("can append to another file while the lockfile exists", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, LOCK);
    const summary = path.join(folder, "summary");
    await fs.writeFile(file, OLD);
    await fs.writeFile(summary, "earlier\n");

    await expect(publish(folder, summary)).resolves.toBe("");
    await expect(fs.readFile(summary, "utf8")).resolves.toContain(
      "earlier\n### next-routes-lockfile",
    );
    await expect(fs.readFile(file, "utf8")).resolves.toBe(OLD);
  });

  it("can still create a summary that starts with the lockfile name", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, "next-routes.lock.notes");

    await expect(publish(folder, file)).resolves.toBe("");
    await expect(fs.readFile(file, "utf8")).resolves.toContain(
      "### next-routes-lockfile",
    );
  });

  it("does not create a missing lockfile through a junction", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const alias = path.join(await makeTempDir(), "alias");
    await fs.symlink(folder, alias, "junction");

    await expect(publish(folder, path.join(alias, LOCK))).resolves.toContain(
      COLLISION,
    );
    await expect(fs.readdir(folder)).resolves.toStrictEqual([]);
  });

  it("can still write an unrelated summary while the lockfile is missing", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, "summary");
    await fs.writeFile(file, "earlier\n");

    await expect(publish(folder, file)).resolves.toBe("");
    await expect(fs.readFile(file, "utf8")).resolves.toContain(
      "earlier\n### next-routes-lockfile",
    );
    await expect(fs.readdir(folder)).resolves.toStrictEqual(["summary"]);
  });
});

describe("an output that cannot be inspected", () => {
  it("keeps a private failed destination out of warnings", async () => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, "secret-folder", "summary");
    const warning = await publish(folder, file);

    expect(warning).toContain("Could not write the summary of the job.");
    expect(warning).toContain("GITHUB_STEP_SUMMARY");
    expect(warning).not.toContain("secret-folder");
  });

  it.each<{ readonly error: unknown; readonly code: string }>([
    { code: "", error: new Error("private-folder") },
    { code: "", error: undefined },
    { code: "", error: { code: 0 } },
    { code: "EACCES: ", error: { code: "EACCES" } },
  ])("warns without writing after $error", async ({ error, code }) => {
    expect.hasAssertions();

    const folder = await makeTempDir();
    const file = path.join(folder, "summary");
    const lookup = vi.spyOn(fs, "lstat").mockRejectedValue(error);
    try {
      await expect(publish(folder, file)).resolves.toBe(
        `::warning title=next-routes-lockfile::Could not write the summary of the job. ${code}Set GITHUB_STEP_SUMMARY to a separate writable file and run the job again.\n`,
      );
    } finally {
      lookup.mockRestore();
    }

    await expect(fs.readdir(folder)).resolves.toStrictEqual([]);
  });
});
