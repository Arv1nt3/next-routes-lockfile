// Splits a text into what a reader takes for one character: a letter with
// its accents, or an emoji made of several. That is its default.
const CHARACTERS = new Intl.Segmenter();

// What a terminal shows two columns wide, by the blocks that Unicode calls
// wide in East Asian Width: the letters of Chinese, Japanese and Korean with
// the marks that go with them, such as the long vowel mark `ー`, and their
// punctuation and full-width forms. The half-width forms after them take one
// column. An emoji takes two, whether it is one by default or a character
// followed by the selector that asks for an emoji (U+FE0F), as in `❤️` or a
// keycap such as `1️⃣`: the range from that selector on holds forms of CJK
// punctuation.
const WIDE =
  /[\u{1100}-\u{115F}\u{2E80}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FF01}-\u{FF60}\u{FFE0}-\u{FFE6}\u{1B000}-\u{1B2FF}\u{20000}-\u{3FFFD}\p{Emoji_Presentation}\u{FE0F}-\u{FE6F}]/u;

const NARROW_COLUMNS = 1;
const WIDE_COLUMNS = 2;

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
    columns += WIDE.test(segment) ? WIDE_COLUMNS : NARROW_COLUMNS;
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
