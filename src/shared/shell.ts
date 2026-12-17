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
// Words that `cmd.exe`, PowerShell and Git Bash all read as they are. A `,`
// makes a list in PowerShell, and an `@` in front a splat. PowerShell also
// takes a bare `--` away before a script such as `npx.ps1` gets it.
const PLAIN_TYPED_WINDOWS_WORD = /^(?!--$)[\w+./:-]+$/u;
// What one of `sh`, PowerShell and `cmd.exe` acts on inside double quotes:
// `$` and the backtick in the first two, `%`, `!` and `^` in `cmd.exe`, and
// the typographic double quotes that PowerShell takes for `"`. A backslash in
// front of another one, or in front of the closing quote, escapes it in `sh`
// or for the program.
const UNEVEN_IN_DOUBLE_QUOTES = /["“”„$`%!^]|\\\\|\\$/u;
// The characters that PowerShell takes for a single quote: the ASCII one and
// the typographic ones, which text copied from a document holds.
const POWERSHELL_SINGLE_QUOTES = /['‘’‚‛]/gu;
const LINE_BREAK = /[\n\r]/u;

/**
 * Writes a word so that a POSIX shell reads it back as that one word. Other
 * shells may read it otherwise: PowerShell takes a bare `,` or a leading `@`
 * as syntax, and `cmd.exe` takes no single quotes. `typedWordOf` writes words
 * for the shells of Windows.
 * @param word - Any text.
 * @returns The word, in single quotes when a shell would not read it as it is.
 */
const quoteWord = (word: string): string =>
  PLAIN_WORD.test(word)
    ? word
    : `'${word.replaceAll(SINGLE_QUOTE, QUOTED_SINGLE_QUOTE)}'`;

// PowerShell reads everything in single quotes as it is, and a single quote
// in them, of any of its kinds, is written twice.
const quotePowerShellWord = (word: string): string =>
  `'${word.replaceAll(POWERSHELL_SINGLE_QUOTES, "$&$&")}'`;

/**
 * Writes a word for a person to type into a shell of a platform.
 *
 * On Windows that shell can be PowerShell, `cmd.exe` or Git Bash, and
 * `cmd.exe` does not read single quotes. Double quotes work in all three
 * for a word that holds nothing they treat differently inside them. No
 * quoting works in all three for any other word, so it is written for
 * PowerShell, the shell that Windows and its terminals open by default.
 * @param word - Any text.
 * @param platform - The platform, as `process.platform` names it.
 * @returns The word, quoted where a shell would not read it as it is.
 */
const typedWordOf = (word: string, platform: string): string => {
  if (platform !== WINDOWS) {
    return quoteWord(word);
  }
  if (PLAIN_TYPED_WINDOWS_WORD.test(word)) {
    return word;
  }
  return UNEVEN_IN_DOUBLE_QUOTES.test(word)
    ? quotePowerShellWord(word)
    : `"${word}"`;
};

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
// so an `&` or a `%NAME%` in a word stays text. Two cases are left. A batch
// file such as `npm.cmd` reads its arguments once more, and a word with both
// a quote and one of these characters comes apart there. And no quoting
// keeps a line break: at a line feed the command ends, so the program gets
// only what comes before it, and a carriage return is dropped. `cannotPassOn`
// tells such a word, for the command line to refuse.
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

// Writes one word of a command for a shell.
type Quote = (word: string, position: number) => string;

// A single word is a line that someone wrote for a shell and stays as it is.
const writeLine = (words: readonly string[], quote: Quote): string => {
  const written =
    words.length === SINGLE
      ? words
      : words.map((word, position) => quote(word, position));
  return written.join(" ");
};

/**
 * Writes a command as one line for the shell that Node.js starts: `sh`, or
 * `cmd.exe` on Windows.
 *
 * A single word is already a shell line. Windows also needs the shell to
 * start batch files such as npm.cmd, which may parse their arguments again.
 * On POSIX, the build starts a program with separate arguments directly
 * because a shell may interpret even a plain program name as syntax.
 * @param words - The command, word by word.
 * @param platform - The platform the shell runs on, as `process.platform`
 *   names it.
 * @returns The line to give to the shell.
 */
const commandLineOf = (words: readonly string[], platform: string): string =>
  writeLine(words, platform === WINDOWS ? quoteWindowsWord : quoteWord);

/**
 * Tells whether the shell that Node.js starts on a platform cannot pass a
 * word on as it is. `cmd.exe` ends the command at a line feed and drops a
 * carriage return; `sh` keeps a quoted line break as part of the word.
 * @param word - A word of a command.
 * @param platform - The platform the shell runs on, as `process.platform`
 *   names it.
 * @returns Whether the word would reach the program changed or cut short.
 */
const cannotPassOn = (word: string, platform: string): boolean =>
  platform === WINDOWS && LINE_BREAK.test(word);

/**
 * Writes a command for a person to read, the same way on every system.
 * @param words - The command, word by word.
 * @returns The command for display, with POSIX quoting of its arguments.
 */
const commandTextOf = (words: readonly string[]): string =>
  writeLine(words, quoteWord);

export { cannotPassOn, commandLineOf, commandTextOf, quoteWord, typedWordOf };
