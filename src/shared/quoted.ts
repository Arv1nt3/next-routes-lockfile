// Every character that does not show as itself: a control character, a
// format character such as a zero-width space or a mark that turns the
// direction of text, and a line or paragraph separator. JSON escapes only the
// control characters below U+0020.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const EVERY_INVISIBLE = new RegExp(INVISIBLE.source, "gu");
const HEX = 16;
const ESCAPE_DIGITS = 4;

// The escape of one character, as JavaScript writes it: `\u` and four hex
// digits, or the code point in braces when it has more.
const escapeOf = (character: string): string => {
  const digits = Number(character.codePointAt(0)).toString(HEX);
  return digits.length > ESCAPE_DIGITS
    ? String.raw`\u{${digits}}`
    : String.raw`\u${digits.padStart(ESCAPE_DIGITS, "0")}`;
};

/**
 * Tests for Unicode controls (Cc), format characters (Cf), line separators
 * (Zl) and paragraph separators (Zp).
 * @param text - The text.
 * @returns True for these four categories. A quote or backslash is escaped
 *   by {@link quoted} only to keep the delimiters and escapes unambiguous.
 */
const hasInvisible = (text: string): boolean => INVISIBLE.test(text);

/**
 * Writes text that comes from outside, such as a folder or a line of a file,
 * in double quotes with every character that does not show as itself
 * escaped, so that a terminal or a log shows each of its characters and
 * nothing in it moves the text around it.
 * @param text - The text.
 * @returns The text in double quotes, escaped as a JavaScript string: a
 *   character above U+FFFF that does not show as itself is written as
 *   `\u{...}`, which JSON cannot read, so the result is for people to read,
 *   not for a program to parse.
 */
const quoted = (text: string): string =>
  JSON.stringify(text).replaceAll(EVERY_INVISIBLE, escapeOf);

export { hasInvisible, quoted };
