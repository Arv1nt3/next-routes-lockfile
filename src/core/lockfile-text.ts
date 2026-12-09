// Windows editors and PowerShell start a UTF-8 file with this mark. It says
// nothing about the content, so the file is read as if it were not there.
// Each side of a merge conflict may come from a file that started with one,
// so it is left out at the start of every line, not only of the first.
const BYTE_ORDER_MARK = /^﻿/u;
// What reading as UTF-8 gives for each byte that is not part of UTF-8 text.
// `update` never writes the character itself (it encodes it in a route), so
// wherever it stands the file was not UTF-8. A UTF-16 file also holds a NUL
// byte beside every ASCII character.
const REPLACEMENT_CHARACTER = "�";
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
 * @returns False for a file in another encoding, such as UTF-16, and for one
 *   with any byte that is not UTF-8.
 */
const isUtf8Text = (text: string): boolean =>
  !text.includes(REPLACEMENT_CHARACTER) && !text.includes(NUL);

/**
 * Splits text into lines as an editor shows them: without a byte order mark,
 * at LF, CRLF or CR, and without the spaces and tabs at the end of a line.
 * @param text - The content of a file.
 * @returns Its lines; the first one is line 1.
 */
const linesOf = (text: string): string[] =>
  text
    .split(LINE_BREAK)
    .map((line) =>
      line.replace(BYTE_ORDER_MARK, "").replace(TRAILING_BLANKS, ""),
    );

export { isUtf8Text, linesOf };
