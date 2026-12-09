// Splits a text into what a reader takes for one character: a letter with
// its accents, or an emoji made of several. That is its default.
const CHARACTERS = new Intl.Segmenter();

// A character whose first code point a terminal shows two columns wide, by
// the blocks that Unicode calls wide in East Asian Width: the letters of
// Chinese, Japanese and Korean with the marks that go with them, such as the
// long vowel mark `ー`, their punctuation and full-width forms, Tangut and
// Khitan, and the symbols that go with them. An emoji is two columns wide.
// The blocks are those for which Node.js, which measures with the tables of
// Unicode, gives two columns. A character outside them takes one column, as
// the C library of Linux counts it, also where Node.js counts the parts that
// Unicode splits it into, as for the musical notes from U+1D15E.
// Left out between the blocks: U+303F, a half space, and U+3248 to U+324F,
// whose width depends on the terminal. The enclosed ideographs start below
// the letters of the flags (U+1F1E6 to U+1F1FF), which are emoji anyway.
const WIDE =
  /^[\u{1100}-\u{115F}\u{2329}-\u{232A}\u{2630}-\u{2637}\u{268A}-\u{268F}\u{2E80}-\u{303E}\u{3040}-\u{3247}\u{3250}-\u{A4CF}\u{A960}-\u{A97C}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE10}-\u{FE19}\u{FE30}-\u{FE6F}\u{FF01}-\u{FF60}\u{FFE0}-\u{FFE6}\u{16FE0}-\u{18DFF}\u{1AFF0}-\u{1B2FF}\u{1D300}-\u{1D376}\u{1F1E5}-\u{1F265}\u{20000}-\u{3FFFD}\p{Emoji_Presentation}]/u;

// What takes no column of its own: a mark that goes on the character before
// it, and a format character such as a zero-width space or a mark that sets
// the direction of text. A soft hyphen (U+00AD) is a format character that
// terminals show as a hyphen.
const NO_WIDTH = /^(?:(?!\u{AD})[\p{Cf}\p{Me}\p{Mn}])+$/u;

// The selector that asks for a character as an emoji, as in `❤️` or a keycap
// such as `1️⃣`. It changes only a character that has an emoji form: a letter
// stays a letter.
const EMOJI_STYLE = "\u{FE0F}";
const HAS_EMOJI_FORM = /\p{Emoji}/u;

const NO_COLUMNS = 0;
const NARROW_COLUMNS = 1;
const WIDE_COLUMNS = 2;

const columnsOfCharacter = (character: string): number => {
  if (WIDE.test(character)) {
    return WIDE_COLUMNS;
  }
  if (NO_WIDTH.test(character)) {
    return NO_COLUMNS;
  }
  return character.includes(EMOJI_STYLE) && HAS_EMOJI_FORM.test(character)
    ? WIDE_COLUMNS
    : NARROW_COLUMNS;
};

/**
 * Counts the columns in which a terminal shows a text. A letter with accents
 * takes the columns of the letter, and an emoji made of several takes those
 * of one.
 * @param text - The text, without line breaks or control characters.
 * @returns The number of columns.
 */
const columnsOf = (text: string): number => {
  let columns = 0;
  for (const { segment } of CHARACTERS.segment(text)) {
    columns += columnsOfCharacter(segment);
  }
  return columns;
};

/**
 * Pads a text with spaces at its end, so that what follows it on a terminal
 * starts at the same column as after any other text padded to as many.
 * @param text - The text.
 * @param columns - The columns it is to take, at least those of the text.
 * @returns The padded text.
 */
const padToColumns = (text: string, columns: number): string =>
  `${text}${" ".repeat(columns - columnsOf(text))}`;

export { columnsOf, padToColumns };
