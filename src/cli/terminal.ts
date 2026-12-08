import type { Output } from "./system.js";
import type { Tone } from "../report/render.js";
import process from "node:process";
import { styleText } from "node:util";

/** The two streams a command prints to. */
type StreamName = "stderr" | "stdout";

type Format = Parameters<typeof styleText>[0];

// The look of each meaning. Only the basic colours are used, which every
// colour scheme of a terminal keeps readable.
const FORMATS: Readonly<Record<Tone, Format>> = {
  added: "green",
  changed: "yellow",
  command: "bold",
  failure: ["bold", "red"],
  note: "dim",
  removed: "red",
  success: ["bold", "green"],
};

// The values of `FORCE_COLOR` that Node.js takes for "on". Any other value
// switches the colours off.
const FORCED_ON: ReadonlySet<string> = new Set(["", "1", "2", "3", "true"]);

// What a terminal answers when it shows no colours, for its type or because
// `NO_COLOR` is set.
const NO_COLOURS = 1;

// Decided here, by the rules of Node.js, and not left to `styleText`: only
// its newer versions look at the stream, and the oldest that this package
// supports colour the text for a file or a pipe as well.
const showsColours = (name: StreamName): boolean => {
  const forced = process.env["FORCE_COLOR"];
  if (forced !== undefined) {
    return FORCED_ON.has(forced);
  }
  // Only a terminal can be asked for its colours. A pipe or a file is a
  // stream of another kind, which has neither property.
  const stream = process[name];
  if (!stream.isTTY) {
    return false;
  }
  return stream.getColorDepth() > NO_COLOURS;
};

/**
 * Makes an output of a stream of the process.
 *
 * Text painted for it has colours only where they show: a terminal gets
 * colours, a pipe, a file and a log get plain text, and the `NO_COLOR` and
 * `FORCE_COLOR` variables override both.
 * @param name - Which stream of the process.
 * @returns The output.
 */
const outputOf = (name: StreamName): Output => ({
  paint: (text, tone) =>
    showsColours(name)
      ? styleText(FORMATS[tone], text, { validateStream: false })
      : text,
  write: (text) => process[name].write(text),
});

export { outputOf };
