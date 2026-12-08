// Windows editors and PowerShell start a UTF-8 file with this mark. It says
// nothing about the content, so the file is read as if it were not there.
const BYTE_ORDER_MARK = "\uFEFF";
// What reading as UTF-8 gives for a file that is not UTF-8 text. A UTF-16
// file starts with bytes that are not UTF-8, which read as this character,
// and holds a NUL byte beside every ASCII character.
const REPLACEMENT_CHARACTER = "\uFFFD";
const NUL = "\u0000";
// Git may rewrite line endings on checkout, and old Mac editors end a line in
// a carriage return alone.
const LINE_BREAK = /\r\n|\r|\n/u;
// An editor may leave blanks at the end of a line, where nobody sees them.
// The last field of a lockfile line never ends in one, since a route is
// written with its white space encoded.
const TRAILING_BLANKS = /[ \t]+$/u;

/**
 * Tells whether text that was read as UTF-8 came from a UTF-8 file.
 * @param text - The content of a file, read as UTF-8.
 * @returns False for a file in another encoding, such as UTF-16.
 */
const isUtf8Text = (text: string): boolean =>
  !text.startsWith(REPLACEMENT_CHARACTER) && !text.includes(NUL);

const withoutByteOrderMark = (text: string): string =>
  text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text;

/**
 * Splits text into lines as an editor shows them: without a byte order mark,
 * at LF, CRLF or CR, and without the spaces and tabs at the end of a line.
 * @param text - The content of a file.
 * @returns Its lines; the first one is line 1.
 */
const linesOf = (text: string): string[] =>
  withoutByteOrderMark(text)
    .split(LINE_BREAK)
    .map((line) => line.replace(TRAILING_BLANKS, ""));

export { isUtf8Text, linesOf };
