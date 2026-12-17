import { onTestFinished, vi } from "vitest";
import process from "node:process";

type StreamName = "stderr" | "stdout";

// A listener of a stream, which the stream hands back as any function.
const isListener = (value: unknown): value is (error: unknown) => void =>
  typeof value === "function";

// Only the listeners added after this point belong to the test.
const saveListeners = (name: StreamName): (() => void) => {
  const stream = process[name];
  const before = new Set(stream.listeners("error"));
  return () => {
    for (const listener of stream.listeners("error")) {
      if (!before.has(listener) && isListener(listener)) {
        stream.off("error", listener);
      }
    }
  };
};

// Puts the streams and the exit code of the process back when the test ends.
const restoreProcessAfterTest = (): void => {
  const { argv, exitCode } = process;
  onTestFinished(saveListeners("stderr"));
  onTestFinished(saveListeners("stdout"));
  onTestFinished(() => {
    process.argv = argv;
    process.exitCode = exitCode;
    vi.restoreAllMocks();
  });
};

export { restoreProcessAfterTest, saveListeners };
export type { StreamName };
