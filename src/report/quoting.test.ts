import { codeSpan, quoteBlock, visibly } from "./quoting.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

// A name, and the code span that Markdown shows as that name.
interface SpanCase {
  readonly span: string;
  readonly text: string;
}

describe(quoteBlock, () => {
  it("indents every line that has something on it", () => {
    expect.hasAssertions();

    expect(quoteBlock("npm run build")).toBe("    npm run build");
    expect(quoteBlock("TypeError: boom\n\n  at record\n")).toBe(
      "    TypeError: boom\n\n      at record\n",
    );
  });
});

describe(visibly, () => {
  it("leaves a name as it is when each of its characters shows", () => {
    expect.hasAssertions();

    expect(visibly(String.raw`C:\apps\web "new"`)).toBe(
      String.raw`C:\apps\web "new"`,
    );
  });

  it.each(["apps/\nweb", "apps/\rweb", "apps/\tweb", "apps/\u0007web"])(
    "quotes %j, so that its control character shows",
    (name) => {
      expect.hasAssertions();

      expect(visibly(name)).toBe(JSON.stringify(name));
    },
  );

  it("escapes what JSON leaves as it is", () => {
    expect.hasAssertions();

    expect(visibly("apps/\u007F\u0085\u{200B}\u{2028}web")).toBe(
      String.raw`"apps/\u007f\u0085\u200b\u2028web"`,
    );
  });
});

describe(codeSpan, () => {
  it.each<SpanCase>([
    { span: "`apps/web`", text: "apps/web" },
    { span: "``a`b``", text: "a`b" },
    { span: "`` `a ``", text: "`a" },
    { span: "``` a`` ```", text: "a``" },
    { span: "`  a `", text: " a" },
    { span: "` a  `", text: "a " },
    { span: '`"one\\n\\ntwo"`', text: "one\n\ntwo" },
    { span: '``"a`\\t"``', text: "a`\t" },
    // Markdown keeps every space of a code span that holds only spaces.
    { span: "` `", text: " " },
    { span: "`   `", text: "   " },
    { span: "` \u{A0} `", text: "\u{A0}" },
  ])("sets $text apart as $span", ({ span, text }) => {
    expect.hasAssertions();

    expect(codeSpan(text)).toBe(span);
  });
});
