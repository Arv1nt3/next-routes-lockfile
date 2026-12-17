import { describe, expect, it, vi } from "vitest";
import { hasInvisible, quoted } from "./quoted.js";

vi.setConfig({ testTimeout: 1000 });

// A text, and how it is written quoted.
interface QuoteCase {
  readonly name: string;
  readonly text: string;
  readonly written: string;
}

describe(quoted, () => {
  it.each<QuoteCase>([
    { name: "a backslash", text: "\\", written: String.raw`"\\"` },
    { name: "a plain text", text: "2.1", written: '"2.1"' },
    { name: "a quote", text: 'a"b', written: String.raw`"a\"b"` },
    { name: "a line break", text: "a\nb", written: String.raw`"a\nb"` },
    { name: "an escape", text: "a\u001Bb", written: String.raw`"a\u001bb"` },
    { name: "a delete", text: "a\u007Fb", written: String.raw`"a\u007fb"` },
    { name: "a control of C1", text: "\u0085", written: String.raw`"\u0085"` },
    {
      name: "a zero-width space",
      text: "\u{200B}",
      written: String.raw`"\u200b"`,
    },
    {
      name: "a direction mark",
      text: "\u{202E}",
      written: String.raw`"\u202e"`,
    },
    {
      name: "a line separator",
      text: "\u{2028}",
      written: String.raw`"\u2028"`,
    },
    {
      name: "a paragraph separator",
      text: "\u{2029}",
      written: String.raw`"\u2029"`,
    },
    { name: "a tag", text: "\u{E0041}", written: String.raw`"\u{e0041}"` },
    {
      name: "a letter beyond the BMP",
      text: "\u{17000}",
      written: '"\u{17000}"',
    },
  ])("writes $name so that it shows", ({ text, written }) => {
    expect.hasAssertions();

    expect(quoted(text)).toBe(written);
  });
});

describe(hasInvisible, () => {
  it.each(["a\u0000", "\u007F", "\u0085", "\u{200B}", "\u{2028}", "\u{2029}"])(
    "finds %j",
    (text) => {
      expect.hasAssertions();

      expect(hasInvisible(text)).toBe(true);
    },
  );

  it.each(["apps/web", "漢", "\u{1F600}", "a b", '"', "\\"])(
    "finds nothing in %j",
    (text) => {
      expect.hasAssertions();

      expect(hasInvisible(text)).toBe(false);
    },
  );
});
