import { cannotPassOn } from "../shared/shell.js";
import { codeSpan } from "../report/quoting.js";
import { parseArgs } from "node:util";

/** What the command line does with the routes of a build. */
type Command = "check" | "update";

/** A request to build an app and compare or record its routes. */
interface RunRequest {
  /** The build command that was given, word by word; empty for `next build`. */
  readonly build: readonly string[];
  readonly command: Command;
  /** Whether the result is also written as a comment on the pull request. */
  readonly comment: boolean;
  /** The folder of the app as it was typed; undefined for the current folder. */
  readonly dir: string | undefined;
  readonly json: boolean;
  readonly kind: "run";
}

/** What a command line asks for. */
type Invocation =
  | RunRequest
  | { readonly kind: "help" }
  | { readonly kind: "invalid"; readonly problem: string }
  | { readonly kind: "version" };

interface OptionToken {
  /** Where the option is on the command line. */
  readonly index: number;
  readonly kind: "option";
  readonly name: string;
  /** The option as it was typed, for example `-h` for `help`. */
  readonly rawName: string;
  readonly value: string | undefined;
  /** Whether the value was written in the same word, after `=`. */
  readonly inlineValue: boolean | undefined;
}

type Token =
  | OptionToken
  | { readonly index: number; readonly kind: "option-terminator" }
  | {
      readonly index: number;
      readonly kind: "positional";
      readonly value: string;
    };

// The command line, cut where the build command starts.
interface Words {
  /** The build command; undefined when the command line has none. */
  readonly build: readonly string[] | undefined;
  /** The command and the options of next-routes-lockfile. */
  readonly own: readonly string[];
  /** Whether `--` stood in front of the build command. */
  readonly separated: boolean;
}

const SEPARATOR = "--";
// The first word that is not an option is the command, `check` or `update`.
// The one after it starts the build command.
const BUILD_WORD = 1;
const OPTION_PREFIX = "-";
const CUT_BUILD_COMMAND =
  "The build command has a line break, which cmd.exe, where the build runs on Windows, cannot pass on. Put the command in a script, for example `build.cmd`, and give that as the build command.";
const EMPTY_BUILD_COMMAND =
  "The build command is empty. Give it after `--`, for example `-- npm run build`, or leave it out to build with `next build`.";
const NO_PROGRAM =
  "The build command starts with an empty word, so it names no program to run. A variable that is not set gives such a word. Give the program first, for example `-- npm run build`.";
const DIR_NEEDED =
  "`--dir` needs the folder of the app, for example `--dir apps/web`.";
const DIR_AFTER_EQUALS =
  " A folder whose name starts with `-` goes after `=`, as in `--dir=-site`.";
const FLAGS: ReadonlySet<string> = new Set([
  "comment",
  "help",
  "json",
  "version",
]);

const USAGE = `Usage: next-routes-lockfile <command> [options] [--] [<build command>]

Records how every route of a Next.js app renders, and fails when that changes.

Commands:
  check          Build the app and fail if its routes differ from next-routes.lock
  update         Build the app and write its routes to next-routes.lock

Options:
  --dir <path>   The folder of the app, when it is not the current folder
  --json         Print the result as JSON
  --comment      In GitHub Actions, also write the result as a comment on the
                 pull request. Needs the token of the job, with
                 pull-requests: write. Prefer NEXT_ROUTES_LOCKFILE_TOKEN,
                 hidden from the build. The fallback GITHUB_TOKEN is also
                 available to the build.
  -h, --help     Show this help
  -v, --version  Show the version

The app is built with \`next build\`. To build it another way, put the build
command last, for example:

  next-routes-lockfile check -- npm run build

Put options first. Everything after \`--\` is the build command. Use \`'--'\` in
PowerShell. Always include the separator if the program name starts with
\`-\` or is itself \`check\` or \`update\`.
`;

// `parseArgs` only splits the words here. It runs in its lenient mode, because
// the messages of its strict mode point at `--`, which means something else
// on this command line.
const tokenize = (words: readonly string[]): readonly Token[] =>
  parseArgs({
    allowPositionals: true,
    args: [...words],
    options: {
      comment: { type: "boolean" },
      dir: { type: "string" },
      help: { short: "h", type: "boolean" },
      json: { type: "boolean" },
      version: { short: "v", type: "boolean" },
    },
    strict: false,
    tokens: true,
  }).tokens;

// The build command starts after `--`, or at the first word after the command
// that is not an option, whichever comes first. The second rule is there
// because PowerShell takes a bare `--` away before a command line gets here,
// and a line from the documentation has to work in every shell.
const splitAtBuildCommand = (argv: readonly string[]): Words => {
  const tokens = tokenize(argv);
  const separator = tokens.find((token) => token.kind === "option-terminator");
  const word = tokens.filter((token) => token.kind === "positional")[
    BUILD_WORD
  ];
  const end = Math.min(
    separator?.index ?? argv.length,
    word?.index ?? argv.length,
  );
  const [first, ...others] = argv.slice(end);
  const separated = first === SEPARATOR;
  const build = separated ? others : argv.slice(end);
  return {
    build: first === undefined ? undefined : build,
    own: argv.slice(0, end),
    separated,
  };
};

// A word after `--dir` that starts with `-` is far more likely the next
// option than a folder. One written after `=` can only be the folder.
const isUsablePath = ({ inlineValue, value }: OptionToken): boolean =>
  value !== undefined &&
  value !== "" &&
  (inlineValue === true || !value.startsWith(OPTION_PREFIX));

const dirProblem = (option: OptionToken): string | undefined => {
  if (isUsablePath(option)) {
    return undefined;
  }
  return option.value?.startsWith(OPTION_PREFIX) === true
    ? `${DIR_NEEDED}${DIR_AFTER_EQUALS}`
    : DIR_NEEDED;
};

// The word of the command line that holds an option. `parseArgs` reads
// `-h=1` as the three options `-h`, `-=` and `-1`, and only the whole word is
// something the person typed. `parseArgs` gives the place of a word that is
// there.
const wordOf = (option: OptionToken, words: readonly string[]): string =>
  String(words[option.index]);

const optionProblem = (
  option: OptionToken,
  words: readonly string[],
): string | undefined => {
  if (option.name === "dir") {
    return dirProblem(option);
  }
  if (!FLAGS.has(option.name)) {
    return `Unknown option ${codeSpan(wordOf(option, words))}.`;
  }
  return option.value === undefined
    ? undefined
    : `\`${option.rawName}\` takes no value.`;
};

const isCommand = (word: string | undefined): word is Command =>
  word === "check" || word === "update";

const invalid = (problem: string): Invocation => ({ kind: "invalid", problem });

// An unset variable can give an empty word. Treat white space alone as blank
// too, even where a file with that name could exist.
const isBlank = (word: string): boolean => word.trim() === "";

const hasFlag = (options: readonly OptionToken[], name: string): boolean =>
  options.some((option) => option.name === name);

// Once every option on the line is one that the command knows, asking for
// help or the version wins over the rest of it.
const informationRequestOf = (
  options: readonly OptionToken[],
): Invocation | undefined => {
  if (hasFlag(options, "help")) {
    return { kind: "help" };
  }
  return hasFlag(options, "version") ? { kind: "version" } : undefined;
};

// Without `--`, a second command name such as `check update` is far more
// likely a slip than a program of that name.
const buildCommandProblem = (
  command: Command,
  { build, separated }: Words,
): string | undefined => {
  if (build?.every((word) => isBlank(word)) === true) {
    return EMPTY_BUILD_COMMAND;
  }
  const program = build?.[0];
  if (program !== undefined && isBlank(program)) {
    return NO_PROGRAM;
  }
  return !separated && isCommand(program)
    ? `\`${program}\` after \`${command}\` is a second command, and only one can run. If the build command is a program named \`${program}\`, put \`--\` in front of it (in PowerShell, \`'--'\`).`
    : undefined;
};

const toRunRequest = (
  tokens: readonly Token[],
  options: readonly OptionToken[],
  words: Words,
): Invocation => {
  const command = tokens.find((token) => token.kind === "positional")?.value;
  if (command === undefined) {
    return invalid("Expected a command: `check` or `update`.");
  }
  if (!isCommand(command)) {
    return invalid(
      `Unknown command ${codeSpan(command)}. Expected \`check\` or \`update\`.`,
    );
  }
  const problem = buildCommandProblem(command, words);
  if (problem !== undefined) {
    return invalid(problem);
  }
  return {
    build: words.build ?? [],
    command,
    comment: hasFlag(options, "comment"),
    dir: options.findLast((option) => option.name === "dir")?.value,
    json: hasFlag(options, "json"),
    kind: "run",
  };
};

// A build command that its shell would cut short would build something else
// than what was asked for, and nothing would say so.
const keepWhole = (invocation: Invocation, platform: string): Invocation =>
  invocation.kind === "run" &&
  invocation.build.some((word) => cannotPassOn(word, platform))
    ? invalid(CUT_BUILD_COMMAND)
    : invocation;

/**
 * Reads a command line.
 * @param argv - The arguments after the program name.
 * @param platform - The platform the build command would run on, as
 *   `process.platform` names it.
 * @returns What was asked for, or what is wrong with the arguments.
 */
const parseInvocation = (
  argv: readonly string[],
  platform: string,
): Invocation => {
  const words = splitAtBuildCommand(argv);
  const { own } = words;
  const tokens = tokenize(own);
  const options = tokens.filter((token) => token.kind === "option");
  const problem = options
    .map((option) => optionProblem(option, own))
    .find((found) => found !== undefined);
  if (problem !== undefined) {
    return invalid(problem);
  }
  return keepWhole(
    informationRequestOf(options) ?? toRunRequest(tokens, options, words),
    platform,
  );
};

export { USAGE, parseInvocation };
export type { Command, Invocation, RunRequest };
