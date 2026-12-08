const SINGLE = 1;
const WINDOWS = "win32";
// Words that a shell reads as they are.
const PLAIN_WORD = /^[\w%+,./:=@-]+$/u;
// In `cmd.exe` a `%` starts a variable, and `,` and `=` separate arguments.
const PLAIN_WINDOWS_WORD = /^[\w+./:@\\-]+$/u;
const SINGLE_QUOTE = "'";
// Ends the quoted text, adds a quote, and starts quoted text again.
const QUOTED_SINGLE_QUOTE = String.raw`'\''`;
const BACKSLASHES_BEFORE_QUOTE = /(?<slashes>\\*)"/gu;
const BACKSLASHES_AT_END = /(?<slashes>\\*)$/u;
// What `cmd.exe` acts on in a command line, the double quote included.
const CMD_SPECIAL = /[!"%&()<>^|]/gu;

/**
 * Writes a word so that a POSIX shell reads it back as that one word.
 * PowerShell reads the result the same way, unless the word holds a single
 * quote.
 * @param word - Any text.
 * @returns The word, in single quotes when a shell would not read it as it is.
 */
const quoteWord = (word: string): string =>
  PLAIN_WORD.test(word)
    ? word
    : `'${word.replaceAll(SINGLE_QUOTE, QUOTED_SINGLE_QUOTE)}'`;

// The way Windows programs read their command line: in double quotes, a quote
// is written `\"`, and backslashes count double only in front of a quote.
const quoteForProgram = (word: string): string => {
  const escaped = word
    .replaceAll(BACKSLASHES_BEFORE_QUOTE, String.raw`$<slashes>$<slashes>\"`)
    .replace(BACKSLASHES_AT_END, "$<slashes>$<slashes>");
  return `"${escaped}"`;
};

// `cmd.exe` reads the line before the program does. A `^` in front of every
// character it acts on, the quotes included, makes it hand them on untouched,
// so an `&` or a `%NAME%` in a word stays text. One case is left: a batch
// file such as `npm.cmd` reads its arguments once more, and a word with both
// a quote and one of these characters comes apart there.
//
// The program itself is the exception. `cmd.exe` cuts its name at a space
// unless real quotes hold it together, and a path on Windows has no quote in
// it to get wrong.
const quoteWindowsWord = (word: string, position: number): string => {
  if (PLAIN_WINDOWS_WORD.test(word)) {
    return word;
  }
  const quoted = quoteForProgram(word);
  return position === 0 ? quoted : quoted.replaceAll(CMD_SPECIAL, "^$&");
};

/**
 * Writes a command as one line for the shell that Node.js starts: `sh`, or
 * `cmd.exe` on Windows.
 *
 * A single word is a line that someone wrote for a shell, so it stays as it
 * is. Several words are a program and its arguments, and each is written so
 * that the shell hands it on unchanged.
 * @param words - The command, word by word.
 * @param platform - The platform the shell runs on, as `process.platform`
 *   names it.
 * @returns The line to give to the shell.
 */
const commandLineOf = (words: readonly string[], platform: string): string => {
  if (words.length === SINGLE) {
    return words.join("");
  }
  const quote = platform === WINDOWS ? quoteWindowsWord : quoteWord;
  return words.map((word, position) => quote(word, position)).join(" ");
};

/**
 * Writes a command for a person to read, the same way on every system.
 * @param words - The command, word by word.
 * @returns The command as it is typed in a POSIX shell.
 */
const commandTextOf = (words: readonly string[]): string =>
  commandLineOf(words, "posix");

export { commandLineOf, commandTextOf, quoteWord };
