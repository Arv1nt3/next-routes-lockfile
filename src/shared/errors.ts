/**
 * Gives what went wrong, in the words of whatever was thrown. Anything can be
 * thrown, so the type of a caught value says nothing.
 * @param thrown - What a `catch` caught.
 * @returns The message of an error, or the value as text.
 */
const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);

export { messageOf };
