import { describe, expect, it, vi } from "vitest";
import { partialBuildOf } from "./build-scope.js";

const LENGTH = 10_000;
const OPTIONS = ["node", "next", "build"];
const SELECT = "--debug-build-paths";
const APP = "--experimental-app-only";
vi.setConfig({ testTimeout: 5000 });

describe("partialBuildOf and the effective pattern list", () => {
  it.each([
    ["empty", [SELECT, ""]],
    ["no operand", [SELECT]],
    ["blank operand", [SELECT, " \t"]],
    ["empty inline", [`${SELECT}=`]],
    ["commas", [`${SELECT}=,`]],
    ["blank", [SELECT, ", ,"]],
    ["overridden", [SELECT, "app/page.tsx", `${SELECT}=,`]],
    ["option as an operand", [SELECT, APP, SELECT, "  "]],
  ] as const)("accepts a list with no paths (%s)", (_kind, args) => {
    expect.hasAssertions();
    expect(partialBuildOf([...OPTIONS, ...args])).toBeUndefined();
  });

  it("finds another option after a required operand spelled like a delimiter", () => {
    expect.hasAssertions();
    expect(partialBuildOf([...OPTIONS, SELECT, "--", APP])).toBe(APP);
  });

  it("keeps a nonempty pattern among blanks", () => {
    expect.hasAssertions();
    expect(partialBuildOf([...OPTIONS, SELECT, " , app/a , "])).toBe(SELECT);
  });

  it("processes a long command without consuming a stack frame for each argument", () => {
    expect.hasAssertions();

    const flags = Array.from({ length: LENGTH }, () => "--webpack");

    expect(partialBuildOf([...OPTIONS, ...flags, APP])).toBe(APP);
  });
});
