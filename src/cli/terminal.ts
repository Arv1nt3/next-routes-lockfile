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

/**
 * Makes an output of a stream of the process.
 *
 * Text painted for it has colours only where they show. Node.js decides that
 * for the stream: a terminal gets colours, a pipe, a file and a log get plain
 * text, and the `NO_COLOR` and `FORCE_COLOR` variables override both.
 * @param name - Which stream of the process.
 * @returns The output.
 */
const outputOf = (name: StreamName): Output => ({
  paint: (text, tone) =>
    styleText(FORMATS[tone], text, { stream: process[name] }),
  write: (text) => process[name].write(text),
});

export { outputOf };
