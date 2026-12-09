// A lockfile line separates its fields with spaces, so a route is written
// with its white space percent-encoded. `%` is encoded too, so that every
// name reads back as it was: a page at `/a b` is written `/a%20b`, and a page
// whose name really is `/a%20b` is written `/a%2520b`. The replacement
// character is encoded as well: reading a file that is not UTF-8 gives it,
// so a lockfile that holds it is refused.
const ENCODED = /[\s%�]/gu;

/**
 * Writes the name of a route the way a lockfile line holds it.
 * @param route - The route as Next.js names it.
 * @returns The name with `%` and white space percent-encoded.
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
