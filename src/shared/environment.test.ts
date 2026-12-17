import {
  ADAPTER_PATH,
  buildEnvironment,
  failureFileOf,
  otherBuildsFileOf,
  settingOf,
} from "./environment.js";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "./environment.js";
import path from "node:path";

vi.setConfig({ testTimeout: 1000 });

describe("the adapter path", () => {
  it("leads to the adapter module among the entry points of the package", () => {
    expect.hasAssertions();

    const entryPoints = path.dirname(import.meta.dirname);

    expect(ADAPTER_PATH).toBe(path.join(entryPoints, "adapter.js"));
  });
});

describe(settingOf, () => {
  it("reads a variable that is set", () => {
    expect.hasAssertions();

    expect(settingOf({ NAME: "value" }, "NAME")).toBe("value");
  });

  it.each<Environment>([{}, { NAME: "" }, { NAME: undefined }])(
    "takes NAME in %o for not set",
    (environment) => {
      expect.hasAssertions();

      expect(settingOf(environment, "NAME")).toBeUndefined();
    },
  );
});

describe(failureFileOf, () => {
  it("names a file beside the snapshot", () => {
    expect.hasAssertions();

    expect(failureFileOf(path.join("tmp", "routes.lock"))).toBe(
      path.join("tmp", "routes.lock.error"),
    );
  });
});

describe(otherBuildsFileOf, () => {
  it("names a file beside the snapshot", () => {
    expect.hasAssertions();

    expect(otherBuildsFileOf(path.join("tmp", "routes.lock"))).toBe(
      path.join("tmp", "routes.lock.others"),
    );
  });
});

const inherited: Environment = {
  Next_Adapter_Path: "adapter.mjs",
  Path: "keep",
  next_routes_lockfile_action: "registry",
  next_routes_lockfile_bindings: "old",
  next_routes_lockfile_comment_author: "actor",
  next_routes_lockfile_dir: "other",
  next_routes_lockfile_inner_adapter: "real.mjs",
  next_routes_lockfile_snapshot: "out",
  next_routes_lockfile_token: "token",
};

describe(buildEnvironment, () => {
  it("recognizes all reserved aliases on Windows", () => {
    expect.hasAssertions();

    expect(buildEnvironment(inherited, "win32")).toStrictEqual({
      NEXT_ADAPTER_PATH: "adapter.mjs",
      NEXT_ROUTES_LOCKFILE_ACTION: "registry",
      NEXT_ROUTES_LOCKFILE_BINDINGS: "old",
      NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: "actor",
      NEXT_ROUTES_LOCKFILE_DIR: "other",
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "real.mjs",
      NEXT_ROUTES_LOCKFILE_SNAPSHOT: "out",
      Path: "keep",
    });
  });

  it("keeps the first name in Node's lexical order", () => {
    expect.hasAssertions();

    const lower = { next_adapter_path: "lower" };
    const variables = {
      ...lower,
      NEXT_ADAPTER_PATH: "first",
      Next_Adapter_Path: "mixed",
    };

    expect(buildEnvironment(variables, "win32")).toStrictEqual({
      NEXT_ADAPTER_PATH: "first",
    });
  });

  it("does not mistake POSIX application variables for recorder settings", () => {
    expect.hasAssertions();

    const variables = {
      NEXT_ADAPTER_PATH: "real",
      Next_Routes_Lockfile_Token: "token",
      Path: "keep",
      next_adapter_path: "separate",
    };

    expect(buildEnvironment(variables, "linux")).toStrictEqual({
      NEXT_ADAPTER_PATH: "real",
      Path: "keep",
      next_adapter_path: "separate",
    });
  });
});
