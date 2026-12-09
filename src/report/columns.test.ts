import { columnsOf, padToColumns } from "./columns.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const SLASH_AND_THREE_WIDE = 7;

describe(columnsOf, () => {
  it.each([
    ["nothing", "", NONE],
    ["a letter", "a", ONE],
    ["a letter with an accent of its own", "é", ONE],
    ["a letter and an accent that goes on it", "e\u{301}", ONE],
    ["a letter and a tone mark of Chinese on it", "a\u{302A}", ONE],
    ["a Chinese character", "漢", TWO],
    ["a Hiragana letter", "ひ", TWO],
    ["a Katakana letter", "カ", TWO],
    ["the long vowel mark of Japanese", "ー", TWO],
    ["a Korean syllable", "한", TWO],
    [
      "a Korean syllable in letters, as a file system may keep it",
      "\u{1112}\u{1161}\u{11AB}",
      TWO,
    ],
    ["an ideographic space", "\u{3000}", TWO],
    ["a Tangut character", "\u{17000}", TWO],
    ["an ideographic symbol of Tangut", "\u{16FE0}", TWO],
    ["a squared ideograph", "\u{1F210}", TWO],
    ["an emoji", "\u{1F600}", TWO],
    [
      "an emoji made of three joined ones",
      "\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}",
      TWO,
    ],
    ["a heart asked for as an emoji", "\u{2764}\u{FE0F}", TWO],
    ["a heart as text", "\u{2764}", ONE],
    ["a keycap", "1\u{FE0F}\u{20E3}", TWO],
    ["the first half-width Katakana letter", "ｦ", ONE],
    ["the last half-width Korean letter", "ￜ", ONE],
    ["a route in Katakana", "/ブログ", SLASH_AND_THREE_WIDE],
    ["a route with the long vowel mark", "/ー", THREE],
  ])("counts the columns of %s", (_case, text, columns) => {
    expect.hasAssertions();

    expect(columnsOf(text)).toBe(columns);
  });

  it("counts every character of a text", () => {
    expect.hasAssertions();

    expect(columnsOf("ab漢")).toBe(FOUR);
  });
});

describe("columnsOf a character asked for as an emoji", () => {
  it.each([
    ["a copyright sign", "\u{A9}\u{FE0F}", TWO],
    ["a keycap of the number sign", "#\u{FE0F}\u{20E3}", TWO],
    ["a letter, which has no emoji form", "a\u{FE0F}", ONE],
  ])("counts the columns of %s", (_case, text, columns) => {
    expect.hasAssertions();

    expect(columnsOf(text)).toBe(columns);
  });
});

// Unicode splits each of these into a note and the stem or flag that goes on
// it. Node.js counts two or three columns, one for each part; the C library
// of Linux counts one, for the one character.
describe("columnsOf a musical note", () => {
  it.each(["\u{1D15E}", "\u{1D15F}", "\u{1D160}", "\u{1D164}", "\u{1D1BB}"])(
    "counts one column for %s",
    (note) => {
      expect.hasAssertions();

      expect(columnsOf(note)).toBe(ONE);
    },
  );
});

describe("columnsOf characters that take no column", () => {
  it.each([
    ["a zero-width space", "\u{200B}"],
    ["a mark that turns the direction of text", "\u{202E}"],
    ["a byte order mark", "\u{FEFF}"],
    ["a tag character", "\u{E0041}"],
    ["two accents with no letter", "\u{301}\u{301}"],
    ["a circle with no letter", "\u{20DD}"],
    ["the selector of emoji with no character", "\u{FE0F}"],
  ])("counts none for %s", (_case, text) => {
    expect.hasAssertions();

    expect(columnsOf(text)).toBe(NONE);
  });

  it.each([
    ["a soft hyphen", "\u{AD}"],
    ["a number sign of Arabic before a digit", "\u{600}1"],
  ])("counts one for %s", (_case, text) => {
    expect.hasAssertions();

    expect(columnsOf(text)).toBe(ONE);
  });

  it("leaves a zero-width space out between two letters", () => {
    expect.hasAssertions();

    expect(columnsOf("/a\u{200B}b")).toBe(THREE);
  });
});

// The first and the last code point of each block that a terminal shows
// wide.
const BLOCKS: readonly (readonly [string, string])[] = [
  ["\u{1100}", "\u{115F}"],
  ["\u{2329}", "\u{232A}"],
  ["\u{2630}", "\u{2637}"],
  ["\u{268A}", "\u{268F}"],
  ["\u{2E80}", "\u{303E}"],
  ["\u{3040}", "\u{3247}"],
  ["\u{3250}", "\u{A4CF}"],
  ["\u{A960}", "\u{A97C}"],
  ["\u{AC00}", "\u{D7A3}"],
  ["\u{F900}", "\u{FAFF}"],
  ["\u{FE10}", "\u{FE19}"],
  ["\u{FE30}", "\u{FE6F}"],
  ["\u{FF01}", "\u{FF60}"],
  ["\u{FFE0}", "\u{FFE6}"],
  ["\u{16FE0}", "\u{18DFF}"],
  ["\u{1AFF0}", "\u{1B2FF}"],
  ["\u{1D300}", "\u{1D376}"],
  ["\u{1F1E5}", "\u{1F265}"],
  ["\u{20000}", "\u{3FFFD}"],
];

// The code point some places before or after a character.
const shifted = (character: string, by: number): string =>
  String.fromCodePoint((character.codePointAt(NONE) ?? NONE) + by);

const ENDS = BLOCKS.flat();
const NEIGHBOURS = BLOCKS.flatMap(([first, last]) => [
  shifted(first, -ONE),
  shifted(last, ONE),
]);

describe("the blocks that a terminal shows wide", () => {
  it.each(ENDS)("hold %j at an end, in two columns", (character) => {
    expect.hasAssertions();

    expect(columnsOf(character)).toBe(TWO);
  });

  // A mark beside a block takes no column, every other character one.
  it.each(NEIGHBOURS)("leave %j beside them, narrow", (character) => {
    expect.hasAssertions();

    expect(columnsOf(character)).toBeLessThan(TWO);
  });
});

describe(padToColumns, () => {
  it("fills the columns that a text leaves free with spaces", () => {
    expect.hasAssertions();

    expect(padToColumns("/漢", FOUR)).toBe("/漢 ");
  });

  it("lines up routes with emoji, Japanese and plain letters", () => {
    expect.hasAssertions();

    expect(
      ["/1\u{FE0F}\u{20E3}", "/ー", "/ab"].map(
        (route) => `${padToColumns(route, FOUR)}|`,
      ),
    ).toStrictEqual(["/1\u{FE0F}\u{20E3} |", "/ー |", "/ab |"]);
  });

  it("adds nothing to a text that takes all the columns", () => {
    expect.hasAssertions();

    expect(padToColumns("/a", TWO)).toBe("/a");
  });
});
