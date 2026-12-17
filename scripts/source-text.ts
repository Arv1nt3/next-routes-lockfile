import { CST, Lexer } from "yaml";
import assert from "node:assert/strict";
import { isRecord } from "../src/shared/guards.ts";
import { parse } from "@babel/parser";

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Source {
  readonly comments: readonly Span[];
  readonly nodes: readonly Node[];
}

type Node = Readonly<Record<string, unknown>>;

/**
 * Reads the source offsets for a parser node.
 * @param node - The node to locate.
 * @returns Start and end offsets in UTF-16 code units.
 */
const spanOf = (node: unknown): Span => {
  assert.ok(isRecord(node));
  const { start, end } = node;
  assert.ok(typeof start === "number" && typeof end === "number");
  return { end, start };
};

const collect = (value: unknown, visit: (node: Node) => void): void => {
  if (isRecord(value)) {
    if ("type" in value) {
      visit(value);
    }
    for (const child of Object.values(value)) {
      collect(child, visit);
    }
  }
};

const parseSource = (
  file: string,
  text: string,
): ReturnType<typeof parse> | undefined => {
  try {
    return parse(text, {
      attachComment: false,
      plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
      sourceType: "unambiguous",
    });
  } catch {
    // Incomplete snippets still need checking.
    return undefined;
  }
};

/**
 * Finds real comment boundaries and literal data without running the code.
 * @param file - The source path, for JSX.
 * @param text - Source to check.
 * @returns Parsed spans, or undefined for the conservative text scan.
 */
const sourceOf = (file: string, text: string): Source | undefined => {
  const tree = parseSource(file, text);
  if (tree === undefined) {
    return undefined;
  }
  assert.ok(tree.comments);
  const comments = tree.comments.map((item: unknown) => spanOf(item));
  const nodes: Node[] = [];
  collect(tree.program, (node) => {
    nodes.push(node);
  });
  return { comments, nodes };
};

// Exclude the zero-width structural tokens inserted by the YAML lexer.
const STRUCTURE: ReadonlySet<unknown> = new Set([
  "doc-mode",
  "flow-error-end",
  "scalar",
]);

/**
 * Keeps real comments at their original offsets. A scalar's contents can
 * look like a comment, even when they start a line.
 * @param text - Source to check.
 * @returns Text suitable for comment matching.
 */
const yamlSource = (text: string): string => {
  const parts: string[] = [];
  let scalar = false;
  for (const token of new Lexer().lex(text.replaceAll(/\r(?!\n)/gu, "\n"))) {
    const kind = CST.tokenType(token);
    if (!STRUCTURE.has(kind)) {
      parts.push(
        !scalar && kind === "comment"
          ? token
          : token.replaceAll(/[^\r\n]/gu, (character) =>
              " ".repeat(character.length),
            ),
      );
    }
    scalar = kind === "scalar";
  }
  return parts.join("");
};

export { sourceOf, spanOf, yamlSource };
export type { Node };
