import { describe, expect, it, vi } from "vitest";
import { partialBuildOf } from "./build-scope.js";

vi.setConfig({ testTimeout: 5000 });

// The command line of `next build`, up to the options that follow it.
const NEXT_BUILD = ["node", "/app/node_modules/next/dist/bin/next", "build"];

// The command line of `next build` with options, given as one line.
const commandWith = (options: string): string[] => [
  ...NEXT_BUILD,
  ...options.split(" "),
];

describe("partialBuildOf without an option that reports a partial route set", () => {
  it.each([
    "",
    "--webpack apps/web",
    "--experimental-build-mode generate",
    "--experimental-build-mode=generate-env",
    "--experimental-build-mode",
    "--experimental-build-mode --webpack compile",
    "--experimental-build-mode compile --experimental-build-mode generate",
    "--experimental-build-mode=compile --experimental-build-mode generate",
    "--experimental-upload-trace --experimental-app-only",
    "-- --experimental-app-only",
    "-- --debug-build-paths app/page.tsx",
    "apps/web -- --experimental-build-mode compile",
    "compile",
    "--debug-prerender",
  ])("finds nothing in `next build %s`", (options) => {
    expect.hasAssertions();

    expect(partialBuildOf(commandWith(options))).toBeUndefined();
  });
});

describe("partialBuildOf for a build of part of the app", () => {
  it.each([
    ["--debug-build-paths", "--debug-build-paths app/page.tsx"],
    ["--debug-build-paths", "--debug-build-paths=app/*,!app/admin/**"],
    ["--experimental-app-only", "--experimental-app-only"],
    ["--experimental-build-mode compile", "--experimental-build-mode compile"],
    ["--experimental-build-mode compile", "--experimental-build-mode=compile"],
    [
      "--experimental-build-mode compile",
      "--experimental-build-mode generate --experimental-build-mode compile",
    ],
    [
      "--experimental-app-only",
      "--experimental-build-mode compile --experimental-app-only",
    ],
    [
      "--experimental-app-only",
      "--experimental-upload-trace http://localhost:1 --experimental-app-only",
    ],
    [
      "--experimental-app-only",
      "--experimental-upload-trace=http://localhost:1 --experimental-app-only",
    ],
    [
      "--experimental-app-only",
      "--experimental-upload-trace -- --experimental-app-only",
    ],
    [
      "--experimental-app-only",
      "--experimental-build-mode --experimental-app-only",
    ],
  ])("finds %s in `next build --webpack %s`", (option, options) => {
    expect.hasAssertions();

    expect(partialBuildOf(commandWith(`--webpack ${options}`))).toBe(option);
  });

  it("names the first of several such options", () => {
    expect.hasAssertions();

    const argv = commandWith(
      "--experimental-app-only --debug-build-paths=app/page.tsx",
    );

    expect(partialBuildOf(argv)).toBe("--experimental-app-only");
  });
});
