import { describe, expect, it, onTestFinished, vi } from "vitest";
import { stripVTControlCharacters, styleText } from "node:util";
import type { Tone } from "../report/render.js";
import { WriteStream } from "node:tty";
import { outputOf } from "./terminal.js";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

type StreamName = "stderr" | "stdout";

const TONES: readonly Tone[] = [
  "added",
  "changed",
  "command",
  "failure",
  "note",
  "removed",
  "success",
];

const BOLD_RED = styleText(["bold", "red"], "text", { validateStream: false });

// Takes a variable out of the environment until the test ends: that is what
// `stubEnv` does with no value.
const withoutVariable = (name: string, noValue?: string): void => {
  vi.stubEnv(name, noValue);
};

// Leaves it to the stream whether colours show, as in a run that sets neither
// variable.
const withoutColourSettings = (): void => {
  withoutVariable("FORCE_COLOR");
  withoutVariable("NO_COLOR");
};

// Makes a stream of the process a terminal with colours, as Node.js sees one.
// The tests themselves run with both streams in a pipe.
const makeTerminal = (name: StreamName): void => {
  const stream = process[name];
  vi.stubEnv("TERM", "xterm-256color");
  Reflect.defineProperty(stream, "isTTY", { configurable: true, value: true });
  Reflect.defineProperty(stream, "getColorDepth", {
    configurable: true,
    value: (): number => WriteStream.prototype.getColorDepth.call(stream),
  });
  onTestFinished(() => {
    Reflect.deleteProperty(stream, "isTTY");
    Reflect.deleteProperty(stream, "getColorDepth");
  });
};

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

    expect(outputOf("stderr").paint("text", "failure")).toBe(BOLD_RED);
  });
});

describe("outputOf without colours", () => {
  it("leaves the text as it is", () => {
    expect.hasAssertions();

    vi.stubEnv("FORCE_COLOR", "0");

    expect(outputOf("stdout").paint("text", "failure")).toBe("text");
  });
});

describe("outputOf and the stream it prints to", () => {
  it.each<StreamName>(["stderr", "stdout"])(
    "leaves the text as it is for a %s that is a pipe or a file",
    (name) => {
      expect.hasAssertions();

      withoutColourSettings();

      expect(outputOf(name).paint("text", "failure")).toBe("text");
    },
  );

  it("colours the text for a terminal, and for that stream only", () => {
    expect.hasAssertions();

    withoutColourSettings();
    makeTerminal("stderr");

    expect(outputOf("stderr").paint("text", "failure")).toBe(BOLD_RED);
    expect(outputOf("stdout").paint("text", "failure")).toBe("text");
  });

  it("leaves colours out on a terminal when NO_COLOR asks for that", () => {
    expect.hasAssertions();

    withoutColourSettings();
    makeTerminal("stdout");
    vi.stubEnv("NO_COLOR", "1");

    expect(outputOf("stdout").paint("text", "failure")).toBe("text");
  });

  it("colours the text in a pipe when FORCE_COLOR asks for that", () => {
    expect.hasAssertions();

    withoutColourSettings();
    vi.stubEnv("FORCE_COLOR", "1");

    expect(outputOf("stdout").paint("text", "failure")).toBe(BOLD_RED);
  });
});

describe("outputOf and the values of FORCE_COLOR", () => {
  it.each(["", "1", "2", "3", "true"])(
    "colours the text in a pipe for the value '%s'",
    (value) => {
      expect.hasAssertions();

      withoutColourSettings();
      vi.stubEnv("FORCE_COLOR", value);

      expect(outputOf("stdout").paint("text", "failure")).toBe(BOLD_RED);
    },
  );

  it.each(["0", "false", "never"])(
    "leaves colours out on a terminal for the value '%s'",
    (value) => {
      expect.hasAssertions();

      withoutColourSettings();
      makeTerminal("stdout");
      vi.stubEnv("FORCE_COLOR", value);

      expect(outputOf("stdout").paint("text", "failure")).toBe("text");
    },
  );

  it("counts for more than NO_COLOR", () => {
    expect.hasAssertions();

    withoutColourSettings();
    vi.stubEnv("NO_COLOR", "1");
    vi.stubEnv("FORCE_COLOR", "1");

    expect(outputOf("stdout").paint("text", "failure")).toBe(BOLD_RED);
  });
});

describe("outputOf writing", () => {
  it.each<StreamName>(["stderr", "stdout"])(
    "writes to the %s stream of the process",
    (name) => {
      expect.hasAssertions();

      const write = vi.spyOn(process[name], "write").mockReturnValue(true);
      outputOf(name).write("text");

      expect(write).toHaveBeenCalledWith("text");
    },
  );
});
