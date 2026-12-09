// Splits a text into what a reader takes for one character: a letter with
// its accents, or an emoji made of several. That is its default.
const CHARACTERS = new Intl.Segmenter();

// What a terminal shows two columns wide: the letters of Chinese, Japanese
// and Korean, the punctuation and full-width forms that go with them, and
// emoji. The half-width forms of Japanese and Korean letters take one.
const WIDE =
  /(?![\u{FF66}-\u{FFDC}])[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u{3000}-\u{303E}\u{FF01}-\u{FF60}\u{FFE0}-\u{FFE6}\p{Emoji_Presentation}]/u;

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
