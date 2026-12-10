import type { Output } from "./system.js";
import type { Tone } from "../report/render.js";
import { isRecord } from "../shared/guards.js";
import { messageOf } from "../shared/errors.js";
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

// The environment a terminal is asked about its colours with. By no-color.org
// an empty `NO_COLOR` does not count, as Node.js 24 and newer agree, but
// Node.js 22 takes it for a request to leave colours out. Only then is the
// environment copied.
const colourSettings = (): NodeJS.ProcessEnv =>
  process.env["NO_COLOR"] === ""
    ? { ...process.env, NO_COLOR: undefined }
    : process.env;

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
  return stream.getColorDepth(colourSettings()) > NO_COLOURS;
};

const EXIT_ERROR = 2;

// What Node.js says when the program that read a pipe has gone, as `head`
// does once it has its lines.
const BROKEN_PIPE = "EPIPE";

const ignoreFailure = (): void => undefined;

// The streams of this process that could not take all that was written.
const failedStreams = new Set<StreamName>();

// A reader of a pipe that stops early wants no more. That is no failure of
// the run, so its exit code stays. Any other failure leaves the output
// incomplete, which the exit code says, and the error stream too while it
// still works.
const reportFailedWrite = (name: StreamName, error: unknown): void => {
  if (isRecord(error) && error["code"] === BROKEN_PIPE) {
    return;
  }
  failedStreams.add(name);
  // The run may have ended already, so the code is set here as well.
  process.exitCode = EXIT_ERROR;
  if (name === "stdout") {
    // The error stream can fail as well, and then nothing is left to tell.
    process.stderr.once("error", ignoreFailure);
    process.stderr.write(
      `✗ Cannot write the output of next-routes-lockfile: ${messageOf(error)}. What it printed is incomplete: make room where the output goes, or send it somewhere else, then run this again.\n`,
    );
  }
};

/**
 * Makes an output of a stream of the process.
 *
 * Text painted for it has colours only where they show: a terminal gets
 * colours, a pipe, a file and a log get plain text, and the `NO_COLOR` and
 * `FORCE_COLOR` variables override both.
 *
 * A write that fails is reported once, not thrown, and nothing is written
 * after it.
 * @param name - Which stream of the process.
 * @returns The output.
 */
const outputOf = (name: StreamName): Output => {
  // A stream reports a failed write later, as an event. With nobody listening,
  // Node.js would end the process and print the stack of that event.
  let watched = false;
  let failed = false;
  // The settings and the stream stay as they are for the whole run, so the
  // question is asked once, not for every piece of text.
  const colours = showsColours(name);
  const fail = (error: unknown): void => {
    failed = true;
    reportFailedWrite(name, error);
  };
  return {
    paint: (text, tone) =>
      colours
        ? styleText(FORMATS[tone], text, { validateStream: false })
        : text,
    write: (text): void => {
      if (failed) {
        return;
      }
      const stream = process[name];
      if (!watched) {
        stream.on("error", fail);
        watched = true;
      }
      stream.write(text);
    },
  };
};

/**
 * Gives the exit code to end a run with. When an output of this process
 * could not be written in full, what the run printed is incomplete, which
 * counts for more than what it found. Whatever exit code the process held
 * before, set by a module loaded ahead of this one for example, does not
 * count.
 * @param found - The exit code of what the run found.
 * @returns That code, or the one of an error.
 */
const exitCodeAfter = (found: number): number =>
  failedStreams.size > 0 ? EXIT_ERROR : found;

export { exitCodeAfter, outputOf };
