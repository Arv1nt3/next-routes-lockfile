import { hasInvisible, quoted } from "../shared/quoted.js";
import { largestOf } from "../shared/numbers.js";

const BLOCK_INDENT = "    ";
// The start of every line that has something on it.
const LINE_START = /^(?=.)/gmu;
const BACKTICK = "`";
const BACKTICK_RUNS = /`+/gu;
const ONE_MORE = 1;
const SHORTEST_SPAN = 1;
// A name that Markdown would change at an end of a code span without a space
// there. Markdown takes a space off each end only when the span holds more
// than spaces, so a name of spaces alone needs none.
const PADDED = /^(?! +$)(?:[\s`]|.*[\s`]$)/u;

/**
 * Sets text that comes from outside, such as a command or the words of an
 * error, apart from the words around it. A terminal shows it indented.
 * Markdown takes four spaces for a block that it shows as it is, so that
 * nothing in the text is read as syntax.
 * @param text - The text, of one line or more.
 * @returns The text with every line indented.
 */
const quoteBlock = (text: string): string =>
  text.replaceAll(LINE_START, BLOCK_INDENT);

/**
 * Gives a run of backticks longer than every run in a text, so that Markdown
 * does not end a code span or a fenced block inside the text.
 * @param text - What the backticks enclose.
 * @param shortest - The fewest backticks to give.
 * @returns The backticks.
 */
const fenceFor = (text: string, shortest: number): string => {
  const runs = text.match(BACKTICK_RUNS) ?? [];
  const lengths = runs.map((run) => run.length + ONE_MORE);
  return BACKTICK.repeat(largestOf(lengths, shortest));
};

/**
 * Writes a name that comes from outside, such as a folder, so that each of
 * its characters shows. Unquoted, a line break would split the name in two,
 * and two of them would end a paragraph of Markdown. So a name with a line
 * break, a tab, a zero-width space or another character that does not show
 * as itself is written in double quotes with JavaScript display escapes.
 * A format character above U+FFFF uses braces, which JSON does not accept.
 * @param name - The name.
 * @returns The name as it is, or quoted.
 */
const visibly = (name: string): string =>
  hasInvisible(name) ? quoted(name) : name;

/**
 * Sets a name that comes from outside, such as a folder, between backticks.
 * Markdown shows what a code span holds as it is, so a name that has
 * backticks of its own gets more of them around it, and a space inside each
 * end when it starts or ends with a backtick or a space, which Markdown takes
 * off again. A name with a control character is quoted first.
 * @param name - The name.
 * @returns The name in a code span.
 */
const codeSpan = (name: string): string => {
  const shown = visibly(name);
  const fence = fenceFor(shown, SHORTEST_SPAN);
  const padding = PADDED.test(shown) ? " " : "";
  return `${fence}${padding}${shown}${padding}${fence}`;
};

export { codeSpan, fenceFor, quoteBlock, visibly };
