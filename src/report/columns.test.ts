import { columnsOf, padToColumns } from "./columns.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

const NONE = 0;
const ONE = 1;
const TWO = 2;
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
    ["a Korean syllable", "한", TWO],
    ["an ideographic space, the first of the CJK punctuation", "　", TWO],
    ["the last of the CJK punctuation", "〾", TWO],
    ["the first full-width form", "！", TWO],
    ["the last full-width form", "｠", TWO],
    ["the first full-width sign", "￠", TWO],
    ["the last full-width sign", "￦", TWO],
    ["an emoji", "\u{1F600}", TWO],
    [
      "an emoji made of three joined ones",
      "\u{1F469}‍\u{1F469}‍\u{1F467}",
      TWO,
    ],
    ["the first half-width Katakana letter", "ｦ", ONE],
    ["the last half-width Korean letter", "ￜ", ONE],
    ["a route in Katakana", "/ブログ", SLASH_AND_THREE_WIDE],
  ])("counts the columns of %s", (_case, text, columns) => {
    expect.hasAssertions();

    expect(columnsOf(text)).toBe(columns);
  });

  it("counts every character of a text", () => {
    expect.hasAssertions();

    expect(columnsOf("ab漢")).toBe(FOUR);
  });
});

describe(padToColumns, () => {
  it("fills the columns that a text leaves free with spaces", () => {
    expect.hasAssertions();

    expect(padToColumns("/漢", FOUR)).toBe("/漢 ");
  });

  it("adds nothing to a text that takes all the columns", () => {
    expect.hasAssertions();

    expect(padToColumns("/a", TWO)).toBe("/a");
  });
});
