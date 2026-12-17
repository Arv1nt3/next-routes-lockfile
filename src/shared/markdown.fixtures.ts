import assert from "node:assert/strict";

/** The info string's first word and the contents of a fenced block. */
interface Block {
  readonly code: string;
  readonly language: string;
}

// An optional indent of at most three spaces, then three or more of
// the same mark. A closing fence can be longer than its opener.
const FENCE =
  /^ {0,3}(?<marks>(?<symbol>[`~])\k<symbol>{2,})(?<info>[^`\r\n]*)\r?\n(?<code>[\s\S]*?)(?:^ {0,3}\k<marks>\k<symbol>*[ \t]*\r?$|(?![\s\S]))/gmu;

/**
 * Reads fenced blocks including an unclosed final block.
 * @param markdown - The source document.
 * @returns The blocks in order.
 */
const blocksOf = (markdown: string): Block[] =>
  Array.from(
    markdown.matchAll(FENCE),
    (match: {
      readonly groups?: Readonly<Record<string, string>> | undefined;
    }) => {
      assert.ok(match.groups);
      const { code, info } = match.groups;
      assert.ok(typeof code === "string" && typeof info === "string");
      return {
        code,
        language: info.trim().replace(/\s.*$/u, "").toLowerCase(),
      };
    },
  );

/**
 * Reads the text outside fenced examples.
 * @param markdown - The source document.
 * @returns The remaining lines.
 */
const proseOf = (markdown: string): string => markdown.replaceAll(FENCE, "");

export { blocksOf, proseOf };
