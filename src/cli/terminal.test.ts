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

const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
const ONE_LISTENER = 1;

// What was written to each stream of the process, call by call.
type Written = Readonly<Record<StreamName, readonly unknown[]>>;

// A listener of a stream, which the stream hands back as any function.
const isListener = (value: unknown): value is (error: unknown) => void =>
  typeof value === "function";

// Takes the listeners that a test adds to a stream away again when it ends.
const removeListenersAfterTest = (name: StreamName): void => {
  const stream = process[name];
  const before = new Set(stream.listeners("error"));
  onTestFinished(() => {
    for (const listener of stream.listeners("error")) {
      if (!before.has(listener) && isListener(listener)) {
        stream.off("error", listener);
      }
    }
  });
};

// Puts the streams and the exit code of the process back when the test ends.
const restoreProcessAfterTest = (): void => {
  const { exitCode } = process;
  removeListenersAfterTest("stderr");
  removeListenersAfterTest("stdout");
  onTestFinished(() => {
    process.exitCode = exitCode;
  });
};

// Writes to an output of a stream twice, and the stream fails in between
// with an error of this code.
const writeAroundFailure = (
  name: StreamName,
  code: string,
  message: string,
): Written => {
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const output = outputOf(name);
  output.write("first");
  process[name].emit("error", Object.assign(new Error(message), { code }));
  output.write("second");
  return { stderr: stderr.mock.calls, stdout: stdout.mock.calls };
};

describe("outputOf writing", () => {
  it.each<StreamName>(["stderr", "stdout"])(
    "writes to the %s stream of the process",
    (name) => {
      expect.hasAssertions();

      restoreProcessAfterTest();
      const write = vi.spyOn(process[name], "write").mockReturnValue(true);
      outputOf(name).write("text");

      expect(write).toHaveBeenCalledWith("text");
    },
  );

  it("listens to its stream once, however often it writes", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const listeners = process.stdout.listenerCount("error");
    const output = outputOf("stdout");
    output.write("first");
    output.write("second");

    expect(process.stdout.listenerCount("error")).toBe(
      listeners + ONE_LISTENER,
    );
  });
});

describe("outputOf when a write fails", () => {
  it("stops writing quietly when the reader of a pipe has gone", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    process.exitCode = EXIT_DIFFERENT;
    const written = writeAroundFailure("stdout", "EPIPE", "write EPIPE");

    expect(written).toStrictEqual({ stderr: [], stdout: [["first"]] });
    expect(process.exitCode).toBe(EXIT_DIFFERENT);
  });

  it("ends with an error and says why when the output cannot be written", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    process.exitCode = EXIT_DIFFERENT;
    const written = writeAroundFailure(
      "stdout",
      "ENOSPC",
      "ENOSPC: no space left on device, write",
    );

    expect(written).toStrictEqual({
      stderr: [
        [
          "✗ Cannot write the output of next-routes-lockfile: ENOSPC: no space left on device, write. What it printed is incomplete: make room where the output goes, or send it somewhere else, then run this again.\n",
        ],
      ],
      stdout: [["first"]],
    });
    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("ends with an error and writes nothing more when the error stream fails", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const written = writeAroundFailure("stderr", "EIO", "write EIO");

    expect(written).toStrictEqual({ stderr: [["first"]], stdout: [] });
    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("ends with an error and no stack when the error stream fails too", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    writeAroundFailure("stdout", "ENOSPC", "write ENOSPC");
    process.stderr.emit("error", new Error("write ENOSPC"));

    expect(process.exitCode).toBe(EXIT_ERROR);
  });
});
