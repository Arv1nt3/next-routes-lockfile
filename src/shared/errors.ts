/**
 * Gives what went wrong, in the words of whatever was thrown. Anything can be
 * thrown, so the type of a caught value says nothing.
 * @param thrown - What a `catch` caught.
 * @returns The message of an error, or the value as text.
 */
const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);

/**
 * Gives what went wrong together with what caused it. Some errors say little
 * themselves and keep the reason in their cause: a request that got no answer
 * says only "fetch failed", and its cause names the host that was not found.
 * @param thrown - What a `catch` caught.
 * @returns The messages of the error and of its causes, the outermost first.
 */
const reasonOf = (thrown: unknown): string => {
  const cause = thrown instanceof Error ? thrown.cause : undefined;
  return cause === undefined
    ? messageOf(thrown)
    : `${messageOf(thrown)}: ${reasonOf(cause)}`;
};

export { messageOf, reasonOf };
