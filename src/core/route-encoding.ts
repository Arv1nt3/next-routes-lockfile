// A lockfile line separates its fields with spaces and ends at a line break,
// so a route is written with its white space, its control characters and its
// format characters percent-encoded. A format character, such as a
// zero-width space or a mark that turns the direction of text, does not show
// as itself, and would hide in a review what a name holds. A line then shows
// every character it holds, on a terminal as in a review. `%` is encoded
// too, so that every name reads back as it was: a page at `/a b` is written
// `/a%20b`, and a page whose name really is `/a%20b` is written `/a%2520b`.
const ENCODED = /[\s%\p{Cc}\p{Cf}]/gu;

/**
 * Writes the name of a route the way a lockfile line holds it. A report shows
 * routes so too, which keeps each on one line and finds its line in the
 * lockfile.
 * @param route - The route as Next.js names it.
 * @returns The name with `%`, white space, control characters and format
 *   characters percent-encoded.
 */
const encodeRoute = (route: string): string =>
  route.replaceAll(ENCODED, (character) => encodeURIComponent(character));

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

export { decodeRoute, encodeRoute };
