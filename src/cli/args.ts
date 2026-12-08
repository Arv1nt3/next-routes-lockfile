import { parseArgs } from "node:util";

/** What the command line does with the routes of a build. */
type Command = "check" | "update";

/** A request to build an app and compare or record its routes. */
interface RunRequest {
  /** The build command given after `--`, word by word; empty for `next build`. */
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
  readonly kind: "option";
  readonly name: string;
  /** The option as it was typed, for example `-h` for `help`. */
  readonly rawName: string;
  readonly value: string | undefined;
}

type Token =
  | OptionToken
  | { readonly kind: "option-terminator" }
  | { readonly kind: "positional"; readonly value: string };

// The command line, cut at the first `--`.
interface Words {
  /** What follows `--`; undefined when there is no `--`. */
  readonly build: readonly string[] | undefined;
  readonly own: readonly string[];
}

const SEPARATOR = "--";
const OPTION_PREFIX = "-";
const FLAGS: ReadonlySet<string> = new Set([
  "comment",
  "help",
  "json",
  "version",
]);

const USAGE = `Usage: next-routes-lockfile <command> [options] [-- <build command>]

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

The app is built with \`next build\`. To build it another way, give the command
after \`--\`, for example:

  next-routes-lockfile check -- npm run build
`;

const splitAtSeparator = (argv: readonly string[]): Words => {
  if (!argv.includes(SEPARATOR)) {
    return { build: undefined, own: argv };
  }
  const index = argv.indexOf(SEPARATOR);
  const [, ...build] = argv.slice(index);
  return { build, own: argv.slice(0, index) };
};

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

const isUsablePath = (value: string | undefined): boolean =>
  value !== undefined && value !== "" && !value.startsWith(OPTION_PREFIX);

const optionProblem = (option: OptionToken): string | undefined => {
  if (option.name === "dir") {
    return isUsablePath(option.value)
      ? undefined
      : "`--dir` needs the folder of the app, for example `--dir apps/web`.";
  }
  if (!FLAGS.has(option.name)) {
    return `Unknown option \`${option.rawName}\`.`;
  }
  return option.value === undefined
    ? undefined
    : `\`${option.rawName}\` takes no value.`;
};

const isCommand = (word: string): word is Command =>
  word === "check" || word === "update";

const invalid = (problem: string): Invocation => ({ kind: "invalid", problem });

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
  const [command, extra] = tokens
    .filter((token) => token.kind === "positional")
    .map((token) => token.value);
  if (command === undefined) {
    return invalid("Expected a command: `check` or `update`.");
  }
  if (!isCommand(command)) {
    return invalid(
      `Unknown command \`${command}\`. Expected \`check\` or \`update\`.`,
    );
  }
  if (extra !== undefined) {
    return invalid(`Unexpected argument \`${extra}\`.`);
  }
  if (build?.length === 0) {
    return invalid("Expected a build command after `--`.");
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
  const { build, own } = splitAtSeparator(argv);
  const tokens = tokenize(own);
  const options = tokens.filter((token) => token.kind === "option");
  const problem = options
    .map((option) => optionProblem(option))
    .find((found) => found !== undefined);
  if (problem !== undefined) {
    return invalid(problem);
  }
  return informationRequestOf(options) ?? toRunRequest(tokens, options, build);
};

export { USAGE, parseInvocation };
export type { Command, Invocation, RunRequest };
