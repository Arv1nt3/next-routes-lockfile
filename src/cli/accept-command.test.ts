import { describe, expect, it, vi } from "vitest";
import type { RunRequest } from "./args.js";
import { acceptCommandOf } from "./accept-command.js";
import path from "node:path";

vi.setConfig({ testTimeout: 1000 });

const REQUEST: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};

describe(acceptCommandOf, () => {
  it("records the routes of the app in the current folder", () => {
    expect.hasAssertions();

    expect(acceptCommandOf(REQUEST, {})).toBe(
      "npx next-routes-lockfile update",
    );
  });

  it("repeats the folder and the build command of the request", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["npm", "run", "build"],
      dir: "apps/web",
    };

    expect(acceptCommandOf(request, {})).toBe(
      "npx next-routes-lockfile update --dir apps/web -- npm run build",
    );
  });

  it("uses the package manager that started the command", () => {
    expect.hasAssertions();

    const environment = {
      npm_config_user_agent: "pnpm/9.12.0 npm/? node/v22.11.0",
    };

    expect(acceptCommandOf(REQUEST, environment)).toBe(
      "pnpm exec next-routes-lockfile update",
    );
  });

  it("quotes every word that a shell would not read as it is", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["cd apps/web && pnpm build"],
      dir: "my app",
    };

    expect(acceptCommandOf(request, {})).toBe(
      "npx next-routes-lockfile update --dir 'my app' -- 'cd apps/web && pnpm build'",
    );
  });

  it("writes the folder with forward slashes", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, dir: path.join("apps", "web") };

    expect(acceptCommandOf(request, {})).toBe(
      "npx next-routes-lockfile update --dir apps/web",
    );
  });
});
