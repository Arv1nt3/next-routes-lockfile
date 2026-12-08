import {
  ADAPTER_PATH,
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
