import { describe, expect, it, vi } from "vitest";
import type { RunRequest } from "./args.js";
import path from "node:path";
import { targetOf } from "./target.js";

vi.setConfig({ testTimeout: 1000 });

const REQUEST: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};
const CWD = path.resolve("work");

describe(targetOf, () => {
  it("puts the lockfile in the folder the command ran in", () => {
    expect.hasAssertions();

    expect(targetOf(REQUEST, { cwd: CWD, environment: {} })).toStrictEqual({
      file: path.join(CWD, "next-routes.lock"),
      projectDir: CWD,
      subject: {
        accept: "npx next-routes-lockfile update",
        command: "check",
        lockfile: "next-routes.lock",
      },
    });
  });

  it("puts the lockfile in the folder of the app given with --dir", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, dir: path.join("apps", "web") };

    expect(targetOf(request, { cwd: CWD, environment: {} })).toStrictEqual({
      file: path.join(CWD, "apps", "web", "next-routes.lock"),
      projectDir: path.join(CWD, "apps", "web"),
      subject: {
        accept: "npx next-routes-lockfile update --dir apps/web",
        command: "check",
        lockfile: "apps/web/next-routes.lock",
      },
    });
  });

  it("names the command of the request and of the one who ran it", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, command: "update" as const };
    const environment = {
      npm_config_user_agent: "yarn/1.22.22 npm/? node/v22",
    };

    expect(targetOf(request, { cwd: CWD, environment }).subject).toStrictEqual({
      accept: "yarn next-routes-lockfile update",
      command: "update",
      lockfile: "next-routes.lock",
    });
  });
});
