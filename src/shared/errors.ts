const NO_MESSAGE = "";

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
 * themselves and keep the reason elsewhere. A request that got no answer says
 * only "fetch failed", and its cause names the host that was not found. When
 * the host has several addresses, that cause is one error for all of them
 * that has no message of its own.
 * @param thrown - What a `catch` caught.
 * @returns The messages of the error and of its causes, the outermost first.
 */
const reasonOf = (thrown: unknown): string => {
  const gathered: readonly unknown[] =
    thrown instanceof AggregateError && thrown.message === NO_MESSAGE
      ? thrown.errors
      : [];
  const said =
    gathered.length > 0
      ? gathered.map((error) => reasonOf(error)).join(", ")
      : messageOf(thrown);
  const cause = thrown instanceof Error ? thrown.cause : undefined;
  return cause === undefined ? said : `${said}: ${reasonOf(cause)}`;
};

/**
 * Runs a step whose failure must not end what runs it, such as the cleaning
 * up after work that is already done.
 * @param step - What to run.
 * @returns What the step threw, or undefined when it ran through.
 */
const failureOf = async (step: () => Promise<unknown>): Promise<unknown> => {
  try {
    await step();
  } catch (error) {
    return error;
  }
  return undefined;
};

export { failureOf, messageOf, reasonOf };
