import { describe, expect, it, vi } from "vitest";
import { publicPlaceOf, repositoryPlaceOf } from "./repository-place.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const LOCKFILE = "next-routes.lock";

// A job whose workspace holds a checkout in the folder `checkout`, made as
// `actions/checkout` makes one with its `path` option, and an app in it.
interface Job {
  readonly app: string;
  readonly checkout: string;
  readonly workspace: string;
}

const makeJob = async (): Promise<Job> => {
  const workspace = await makeTempDir();
  const checkout = path.join(workspace, "checkout");
  const app = path.join(checkout, "apps", "web");
  await fs.mkdir(app, { recursive: true });
  // A worktree or a submodule has a file named `.git`, a clone a folder.
  await fs.writeFile(path.join(checkout, ".git"), "gitdir: elsewhere\n");
  return { app, checkout, workspace };
};

// The environment of a job with that workspace.
const inJob = (workspace: string): Record<string, string> => ({
  GITHUB_WORKSPACE: workspace,
});

// The lockfile of the app as a repository holds it, when it was named
// through its folders in capitals. A file system that takes them for the
// same folders, as Windows and macOS do, holds the lockfile in small letters;
// one that does not holds a lockfile in other folders.
const heldAs = async (app: string): Promise<string> => {
  try {
    await fs.stat(app.toUpperCase());
    return "apps/web/next-routes.lock";
  } catch {
    return "APPS/WEB/next-routes.lock";
  }
};

describe("repositoryPlaceOf a checkout below the workspace of the job", () => {
  it("names the lockfile from the top of the checkout where the command ran", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.checkout,
      environment: inJob(job.workspace),
    });

    expect(place).toStrictEqual({
      file: "apps/web/next-routes.lock",
      folder: "",
      key: "checkout/apps/web/next-routes.lock",
    });
  });

  it("names the folder where the command ran from the top of the checkout", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.app,
      environment: inJob(job.workspace),
    });

    expect(place).toStrictEqual({
      file: "apps/web/next-routes.lock",
      folder: "apps/web",
      key: "checkout/apps/web/next-routes.lock",
    });
  });

  it("names a command run in the workspace above the checkout as run above it", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.workspace,
      environment: inJob(job.workspace),
    });

    expect(place).toStrictEqual({
      file: "apps/web/next-routes.lock",
      folder: "..",
      key: "checkout/apps/web/next-routes.lock",
    });
  });
});

describe("repositoryPlaceOf nested repositories", () => {
  it("includes the path to a submodule in annotations", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    await fs.mkdir(path.join(job.workspace, ".git"));
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.app,
      environment: inJob(job.workspace),
    });

    expect(place).toStrictEqual({
      file: "checkout/apps/web/next-routes.lock",
      folder: "checkout/apps/web",
    });
  });

  it("finds the outer checkout even below the workspace", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    await fs.writeFile(path.join(job.app, ".git"), "gitdir: elsewhere\n");
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.app,
      environment: inJob(job.workspace),
    });

    expect(place).toStrictEqual({
      file: "apps/web/next-routes.lock",
      folder: "apps/web",
      key: "checkout/apps/web/next-routes.lock",
    });
  });
});

describe("repositoryPlaceOf a lockfile in no repository below the workspace", () => {
  it("checks a workspace root only once", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const entries = vi.spyOn(fs, "lstat");
    try {
      await repositoryPlaceOf(path.join(cwd, LOCKFILE), {
        cwd,
        environment: {},
      });

      expect(entries.mock.calls).toStrictEqual([[path.join(cwd, ".git")]]);
    } finally {
      entries.mockRestore();
    }
  });

  it("names the lockfile from the workspace, as when the workspace is the repository", async () => {
    expect.hasAssertions();

    const workspace = await makeTempDir();
    const app = path.join(workspace, "web");
    await fs.mkdir(app);

    await expect(
      repositoryPlaceOf(path.join(app, LOCKFILE), {
        cwd: workspace,
        environment: inJob(workspace),
      }),
    ).resolves.toStrictEqual({ file: "web/next-routes.lock", folder: "" });
  });

  it("names the lockfile from the folder the command ran in outside a job", async () => {
    expect.hasAssertions();

    const cwd = await makeTempDir();
    const app = path.join(cwd, "web");
    await fs.mkdir(app);

    await expect(
      repositoryPlaceOf(path.join(app, LOCKFILE), { cwd, environment: {} }),
    ).resolves.toStrictEqual({ file: "web/next-routes.lock", folder: "" });
  });

  it("names a lockfile in a folder that is not there as it was given", async () => {
    expect.hasAssertions();

    const workspace = await makeTempDir();
    const missing = path.join(workspace, "missing", LOCKFILE);

    await expect(
      repositoryPlaceOf(missing, {
        cwd: workspace,
        environment: inJob(workspace),
      }),
    ).resolves.toStrictEqual({ file: "missing/next-routes.lock", folder: "" });
  });
});

describe("repositoryPlaceOf a lockfile outside the workspace", () => {
  it("omits the external folder from every public path", async () => {
    expect.hasAssertions();

    const workspace = await makeTempDir();
    const cwd = await makeTempDir();
    const place = await publicPlaceOf(path.join(cwd, LOCKFILE), {
      cwd,
      environment: inJob(workspace),
    });

    expect(place.file).toBe(LOCKFILE);
    expect(place.folder).toBe("");
    expect(place.key).toMatch(/^external-[a-f0-9]{64}$/u);
  });
});

describe("repositoryPlaceOf and external repositories", () => {
  it("uses the nearest nested repository outside the workspace", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const elsewhere = await makeTempDir();
    await fs.mkdir(path.join(job.app, ".git"));
    const place = await repositoryPlaceOf(path.join(job.app, LOCKFILE), {
      cwd: job.app,
      environment: inJob(elsewhere),
    });

    expect(place.file).toBe(LOCKFILE);
    expect(place.folder).toBe("");
  });

  it("names it from the top of the repository that holds it", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const elsewhere = await makeTempDir();

    await expect(
      repositoryPlaceOf(path.join(job.app, LOCKFILE), {
        cwd: elsewhere,
        environment: inJob(elsewhere),
      }),
    ).resolves.toMatchObject({ file: "apps/web/next-routes.lock" });
  });

  it("names it from the workspace when no folder above it is a repository", async () => {
    expect.hasAssertions();

    const outside = await makeTempDir();
    const workspace = await makeTempDir();
    const looked = vi.spyOn(fs, "lstat").mockRejectedValue(new Error("ENOENT"));
    const place = await repositoryPlaceOf(path.join(outside, LOCKFILE), {
      cwd: workspace,
      environment: inJob(workspace),
    });
    looked.mockRestore();

    expect(place.file).toBe(
      path
        .relative(workspace, path.join(outside, LOCKFILE))
        .replaceAll(path.sep, "/"),
    );
  });
});

describe("repositoryPlaceOf a folder named in other letters", () => {
  it("names one lockfile for every spelling of its folder", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const spelled = path.join(job.checkout, "APPS", "WEB", LOCKFILE);
    const place = await repositoryPlaceOf(spelled, {
      cwd: job.checkout,
      environment: inJob(job.workspace),
    });

    expect(place.file).toBe(await heldAs(job.app));
  });
});

describe("repositoryPlaceOf when a link leads to a non-UTF-8 path", () => {
  it("uses the spelling of the link and keeps a distinct comment key", async () => {
    expect.hasAssertions();

    const job = await makeJob();
    const alias = path.join(job.checkout, "alias");
    const bytes = Buffer.concat([
      Buffer.from(job.checkout + path.sep),
      Buffer.from("782dfe", "hex"),
    ]);
    const resolved = vi.spyOn(fs, "realpath").mockResolvedValueOnce(bytes);
    try {
      const place = await repositoryPlaceOf(path.join(alias, LOCKFILE), {
        cwd: job.checkout,
        environment: inJob(job.workspace),
      });

      expect(place).toStrictEqual({
        file: "alias/next-routes.lock",
        folder: "",
        key: "checkout/alias/next-routes.lock",
      });
    } finally {
      resolved.mockRestore();
    }
  });
});
