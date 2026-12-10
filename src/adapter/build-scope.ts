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
const NOT_FOUND = -1;
const ONE_WORD = 1;

// An option as Next.js reads it from one word: `--name=value` holds its own
// value, any other word may take the next one.
interface Option {
  readonly name: string;
  readonly value: string | undefined;
}

const optionOf = (word: string, next: string | undefined): Option => {
  const equals = word.indexOf("=");
  // The build mode takes the next word only when that is no option. Either
  // way the word is compared with `compile`, which is no option, so the next
  // word stands for the value here.
  return equals === NOT_FOUND
    ? { name: word, value: next }
    : { name: word.slice(0, equals), value: word.slice(equals + ONE_WORD) };
};

const partialOptionOf = ({ name }: Option): string | undefined =>
  name === SELECTED_PATHS || name === APP_ROUTER_ONLY ? name : undefined;

// Reads the command line from a word on, with the build mode given before
// it, the way Next.js reads it.
const partialBuildFrom = (
  words: readonly string[],
  mode?: string,
): string | undefined => {
  const [word, next, ...rest] = words;
  if (word === undefined || word === OPTIONS_END) {
    return mode === COMPILE_ONLY ? `${BUILD_MODE} ${COMPILE_ONLY}` : undefined;
  }
  const option = optionOf(word, next);
  const partial = partialOptionOf(option);
  if (partial !== undefined) {
    return partial;
  }
  const after = word === UPLOAD_TRACE ? rest : words.slice(ONE_WORD);
  // The last build mode given is the one that counts.
  return partialBuildFrom(
    after,
    option.name === BUILD_MODE ? option.value : mode,
  );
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
const partialBuildOf = (argv: readonly string[]): string | undefined =>
  partialBuildFrom(argv);

export { partialBuildOf };
