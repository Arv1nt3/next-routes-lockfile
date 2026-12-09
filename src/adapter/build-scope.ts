// Options of `next build` after which the build holds only part of the app.
// They exist in every version of Next.js from 16.2.0 on. `next build` reads
// an option with a value as two words or as one joined by `=`.
const SELECTED_PATHS = "--debug-build-paths";
const APP_ROUTER_ONLY = "--experimental-app-only";
const BUILD_MODE = "--experimental-build-mode";
// The first of the two steps of a split build. It compiles the app and
// renders no route; the step `generate` does that afterwards.
const COMPILE_ONLY = "compile";
const NEXT_WORD = 1;

// The option that a word of the command line is, with its value, if it makes
// the build leave part of the app out.
const partialOptionOf = (
  word: string,
  nextWord: string | undefined,
): string | undefined => {
  const [name, joined] = word.split("=");
  if (name === SELECTED_PATHS || name === APP_ROUTER_ONLY) {
    return name;
  }
  const mode = joined ?? nextWord;
  return name === BUILD_MODE && mode === COMPILE_ONLY
    ? `${BUILD_MODE} ${COMPILE_ONLY}`
    : undefined;
};

/**
 * Finds the option by which `next build` was told to build only part of the
 * app: some of its pages, only the routes of the App Router, or only the
 * compile step of a build that runs in two steps. The routes such a build
 * reports are not those of the app, and a lockfile written from them would
 * let any change to the routes left out pass.
 *
 * Next.js tells an adapter none of this, but the adapter runs in the process
 * of `next build`, whose command line has it.
 * @param argv - The command line of the process, as `process.argv` holds it.
 * @returns The option as it was given, or undefined for a build of the whole
 *   app.
 */
const partialBuildOf = (argv: readonly string[]): string | undefined => {
  for (const [index, word] of argv.entries()) {
    const option = partialOptionOf(word, argv[index + NEXT_WORD]);
    if (option !== undefined) {
      return option;
    }
  }
  return undefined;
};

export { partialBuildOf };
