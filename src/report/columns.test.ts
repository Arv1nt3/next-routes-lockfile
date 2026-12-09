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
    ["a letter and an accent that goes on it", "é", ONE],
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
    ["an ideographic space", "　", TWO],
    ["the last of the CJK punctuation", "〾", TWO],
    ["an emoji", "\u{1F600}", TWO],
    [
      "an emoji made of three joined ones",
      "\u{1F469}‍\u{1F469}‍\u{1F467}",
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

// The first and the last code point of each block that a terminal shows
// wide.
const BLOCKS: readonly (readonly [string, string])[] = [
  ["\u{1100}", "\u{115F}"],
  ["\u{2E80}", "\u{A4CF}"],
  ["\u{AC00}", "\u{D7A3}"],
  ["\u{F900}", "\u{FAFF}"],
  ["\u{FE0F}", "\u{FE6F}"],
  ["\u{FF01}", "\u{FF60}"],
  ["\u{FFE0}", "\u{FFE6}"],
  ["\u{1B000}", "\u{1B2FF}"],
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

  it.each(NEIGHBOURS)("leave %j beside them, in one column", (character) => {
    expect.hasAssertions();

    expect(columnsOf(character)).toBe(ONE);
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
