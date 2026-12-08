import { describe, expect, it, vi } from "vitest";
import { stripVTControlCharacters, styleText } from "node:util";
import type { Tone } from "../report/render.js";
import { outputOf } from "./terminal.js";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

const TONES: readonly Tone[] = [
  "added",
  "changed",
  "command",
  "failure",
  "note",
  "removed",
  "success",
];

describe("outputOf with colours", () => {
  it.each(TONES)("gives %s text a look of its own", (tone) => {
    expect.hasAssertions();

    vi.stubEnv("FORCE_COLOR", "1");
    const painted = outputOf("stdout").paint("text", tone);

    expect(painted).not.toBe("text");
    expect(stripVTControlCharacters(painted)).toBe("text");
  });

  it("paints a failure bold and red", () => {
    expect.hasAssertions();

    vi.stubEnv("FORCE_COLOR", "1");
    const painted = outputOf("stderr").paint("text", "failure");

    expect(painted).toBe(
      styleText(["bold", "red"], "text", { validateStream: false }),
    );
  });
});

describe("outputOf without colours", () => {
  it("leaves the text as it is", () => {
    expect.hasAssertions();

    vi.stubEnv("FORCE_COLOR", "0");

    expect(outputOf("stdout").paint("text", "failure")).toBe("text");
  });
});

describe("outputOf writing", () => {
  it.each(["stderr", "stdout"] as const)(
    "writes to the %s stream of the process",
    (name) => {
      expect.hasAssertions();

      const write = vi.spyOn(process[name], "write").mockReturnValue(true);
      outputOf(name).write("text");

      expect(write).toHaveBeenCalledWith("text");
    },
  );
});
