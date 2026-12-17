// Options of `next build` after which the build holds only part of the app.
// They exist in every version of Next.js from 16.2.0 on.
const SELECTED_PATHS = "--debug-build-paths";
const APP_ROUTER_ONLY = "--experimental-app-only";
const BUILD_MODE = "--experimental-build-mode";
// The first of the two steps of a split build. It compiles the app and
// renders no route; the step `generate` does that afterwards.
const COMPILE_ONLY = "compile";
// After this word every word is a folder to build, even one named like an
// option.
const OPTIONS_END = "--";
// An option of `next build` that takes the next word as its value, whatever
// that word is, so the word is never read as an option or as `--`.
const UPLOAD_TRACE = "--experimental-upload-trace";
const ONE_WORD = 1;

// A comma-separated list may be blank after all its patterns are trimmed.
// Only the last list is effective, even when it clears an earlier selection.
const HAS_PATTERN = /[^,\s]/u;

const valueOf = (word: string, option: string): string | undefined =>
  word.startsWith(`${option}=`)
    ? word.slice(option.length + ONE_WORD)
    : undefined;

interface Scope {
  readonly selected?: boolean | undefined;
  readonly compiled?: boolean | undefined;
}
const applyOption = (
  state: Scope,
  word: string,
  next: string | undefined,
): Scope => {
  const paths =
    word === SELECTED_PATHS ? (next ?? "") : valueOf(word, SELECTED_PATHS);
  // A mode without an operand clears an earlier mode. The next option
  // still needs to be scanned because this operand is optional.
  const mode = valueOf(word, BUILD_MODE);
  const compiled = mode === undefined ? state.compiled : mode === COMPILE_ONLY;
  return {
    compiled: word === BUILD_MODE ? next === COMPILE_ONLY : compiled,
    selected: paths === undefined ? state.selected : HAS_PATTERN.test(paths),
  };
};

const refusalOf = ({ selected, compiled }: Scope): string | undefined => {
  if (selected === true) {
    return SELECTED_PATHS;
  }
  return compiled === true ? `${BUILD_MODE} ${COMPILE_ONLY}` : undefined;
};

/**
 * Finds the option by which `next build` was told to build only part of the
 * app: some of its pages, only the routes of the App Router, or only the
 * compile step of a build that runs in two steps. The routes such a build
 * reports are not those of the app, and a lockfile written from them would
 * let any change to the routes left out pass.
 *
 * Next.js tells an adapter none of this, but the adapter runs in the process
 * of `next build`, whose command line has it. It is read as Next.js reads
 * it: the last build mode given counts, a word after `--` names a folder, and
 * the value of an option is no option, even when it is spelled like one.
 * @param argv - The command line of the process, as `process.argv` holds it.
 * @returns The option as it was given, or undefined for a build of the whole
 *   app.
 */
const partialBuildOf = (argv: readonly string[]): string | undefined => {
  let state: Scope = {};
  const words = argv.entries();
  for (const [index, word] of words) {
    if (word === OPTIONS_END || word === APP_ROUTER_ONLY) {
      return word === OPTIONS_END ? refusalOf(state) : APP_ROUTER_ONLY;
    }
    state = applyOption(state, word, argv[index + ONE_WORD]);
    if (word === UPLOAD_TRACE || word === SELECTED_PATHS) {
      words.next();
    }
  }
  return refusalOf(state);
};

export { partialBuildOf };
