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
}

const SEPARATOR = "--";
// The first word that is not an option is the command, `check` or `update`.
// The one after it starts the build command.
const BUILD_WORD = 1;
const OPTION_PREFIX = "-";
const ONE_WORD = 1;
const EMPTY_BUILD_COMMAND =
  "The build command is empty. Give it after `--`, for example `-- npm run build`, or leave it out to build with `next build`.";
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
                 pull-requests: write, in NEXT_ROUTES_LOCKFILE_TOKEN
  -h, --help     Show this help
  -v, --version  Show the version

The app is built with \`next build\`. To build it another way, put the build
command last, for example:

  next-routes-lockfile check -- npm run build

Everything after \`--\` is the build command. Without \`--\`, the build command
starts at the first word after \`check\` or \`update\` that is not one of the
options above, so the options come first.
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
  const build = first === SEPARATOR ? others : argv.slice(end);
  return {
    build: first === undefined ? undefined : build,
    own: argv.slice(0, end),
  };
};

const isUsablePath = (value: string | undefined): boolean =>
  value !== undefined && value !== "" && !value.startsWith(OPTION_PREFIX);

// The word of the command line that holds an option. `parseArgs` reads
// `-h=1` as the three options `-h`, `-=` and `-1`, and only the whole word is
// something the person typed.
const wordOf = (option: OptionToken, words: readonly string[]): string =>
  words.slice(option.index, option.index + ONE_WORD).join("");

const optionProblem = (
  option: OptionToken,
  words: readonly string[],
): string | undefined => {
  if (option.name === "dir") {
    return isUsablePath(option.value)
      ? undefined
      : "`--dir` needs the folder of the app, for example `--dir apps/web`.";
  }
  if (!FLAGS.has(option.name)) {
    return `Unknown option \`${wordOf(option, words)}\`.`;
  }
  return option.value === undefined
    ? undefined
    : `\`${option.rawName}\` takes no value.`;
};

const isCommand = (word: string): word is Command =>
  word === "check" || word === "update";

const invalid = (problem: string): Invocation => ({ kind: "invalid", problem });

// An empty word, or one of spaces only, is what a shell passes on for a
// variable that is not set. No shell can start it as a program.
const isBlank = (word: string): boolean => word.trim() === "";

const hasFlag = (options: readonly OptionToken[], name: string): boolean =>
  options.some((option) => option.name === name);

// Asking for help or the version wins over anything else on the line.
const informationRequestOf = (
  options: readonly OptionToken[],
): Invocation | undefined => {
  if (hasFlag(options, "help")) {
    return { kind: "help" };
  }
  return hasFlag(options, "version") ? { kind: "version" } : undefined;
};

const toRunRequest = (
  tokens: readonly Token[],
  options: readonly OptionToken[],
  build: readonly string[] | undefined,
): Invocation => {
  const command = tokens.find((token) => token.kind === "positional")?.value;
  if (command === undefined) {
    return invalid("Expected a command: `check` or `update`.");
  }
  if (!isCommand(command)) {
    return invalid(
      `Unknown command \`${command}\`. Expected \`check\` or \`update\`.`,
    );
  }
  if (build?.every((word) => isBlank(word)) === true) {
    return invalid(EMPTY_BUILD_COMMAND);
  }
  return {
    build: build ?? [],
    command,
    comment: hasFlag(options, "comment"),
    dir: options.findLast((option) => option.name === "dir")?.value,
    json: hasFlag(options, "json"),
    kind: "run",
  };
};

/**
 * Reads a command line.
 * @param argv - The arguments after the program name.
 * @returns What was asked for, or what is wrong with the arguments.
 */
const parseInvocation = (argv: readonly string[]): Invocation => {
  const { build, own } = splitAtBuildCommand(argv);
  const tokens = tokenize(own);
  const options = tokens.filter((token) => token.kind === "option");
  const problem = options
    .map((option) => optionProblem(option, own))
    .find((found) => found !== undefined);
  if (problem !== undefined) {
    return invalid(problem);
  }
  return informationRequestOf(options) ?? toRunRequest(tokens, options, build);
};

export { USAGE, parseInvocation };
export type { Command, Invocation, RunRequest };
