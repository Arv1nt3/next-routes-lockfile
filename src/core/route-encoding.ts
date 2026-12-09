// A lockfile line separates its fields with spaces and ends at a line break,
// so a route is written with its white space, its control characters and its
// format characters percent-encoded. A format character, such as a
// zero-width space or a mark that turns the direction of text, does not show
// as itself, and would hide in a review what a name holds. A combining mark
// stays as it is, also one that shows nothing of its own, such as a variation
// selector or the combining grapheme joiner: it belongs to the character
// before it, and an accent written as such a mark is part of many a name.
// `%` is encoded too, so that every name reads back as it was: a page at
// `/a b` is written `/a%20b`, and a page whose name really is `/a%20b` is
// written `/a%2520b`.
const ENCODED = /[\s%\p{Cc}\p{Cf}]/gu;
// The characters that a line may hold and that do not show as themselves.
// White space ends a field, so no field of a line holds any.
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;

const encodeCharacter = (character: string): string =>
  encodeURIComponent(character);

/**
 * Writes the name of a route the way a lockfile line holds it. A report shows
 * routes so too, which keeps each on one line and finds its line in the
 * lockfile.
 * @param route - The route as Next.js names it.
 * @returns The name with `%`, white space, control characters and format
 *   characters percent-encoded.
 */
const encodeRoute = (route: string): string =>
  route.replaceAll(ENCODED, encodeCharacter);

/**
 * Shows the name of a route as a lockfile line spells it, which may differ
 * from the way {@link encodeRoute} writes it, as `/%61bc` for `/abc`. A
 * search of the lockfile then finds the line.
 * @param written - The name as the line holds it, before it is decoded.
 * @returns The name with only its characters that do not show as themselves
 *   percent-encoded.
 */
const spellRoute = (written: string): string =>
  written.replaceAll(INVISIBLE, encodeCharacter);

/**
 * Reads the name of a route back from a lockfile line.
 * @param text - The route as a line writes it.
 * @returns The route as Next.js names it, or undefined when a `%` in it
 *   starts no escape, which `update` never writes.
 */
const decodeRoute = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text);
  } catch {
    // A `%` that is not followed by the escape of a character.
  }
  return undefined;
};

export { decodeRoute, encodeRoute, spellRoute };
