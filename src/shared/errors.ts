const NO_MESSAGE = "";
const MAX_DEPTH = 16;
const MAX_DETAILS = 32;
const ONE_DETAIL = 1;
const MORE = "…";

/**
 * Gives what went wrong, in the words of whatever was thrown. Anything can be
 * thrown, so the type of a caught value says nothing.
 * @param thrown - What a `catch` caught.
 * @returns The message of an error, or the value as text.
 */
const messageOf = (thrown: unknown): string => {
  try {
    return String(thrown instanceof Error ? thrown.message : thrown);
  } catch {
    return "Unknown error";
  }
};

interface Budget {
  readonly remember: (error: unknown) => boolean;
  readonly take: () => boolean;
}

// Bound both the depth of a cause chain and the total work for wide or
// nested aggregates, including primitive values and repeated references.
const budgetForReport = (): Budget => {
  const seen = new Set<unknown>();
  let remaining = MAX_DETAILS;
  return {
    remember: (value): boolean => {
      if (seen.has(value)) {
        return false;
      }
      seen.add(value);
      return true;
    },
    take: (): boolean => {
      remaining -= ONE_DETAIL;
      return remaining >= 0;
    },
  };
};

const describeGroup = (
  thrown: Readonly<Error>,
  budget: Budget,
  describeEntry: (entry: unknown) => string,
): string => {
  const errors: readonly unknown[] =
    thrown instanceof AggregateError && thrown.message === NO_MESSAGE
      ? thrown.errors
      : [];
  if (errors.length === 0) {
    return messageOf(thrown);
  }
  const reasons = [];
  for (const error of errors) {
    if (!budget.take()) {
      reasons.push(MORE);
      break;
    }
    reasons.push(describeEntry(error));
  }
  return reasons.join(", ");
};

const describe = (thrown: unknown, budget: Budget, depth: number): string => {
  if (!(thrown instanceof Error)) {
    return messageOf(thrown);
  }
  if (depth === MAX_DEPTH || !budget.remember(thrown)) {
    return MORE;
  }
  const said = describeGroup(thrown, budget, (entry) =>
    describe(entry, budget, depth + ONE_DETAIL),
  );
  const { cause } = thrown;
  if (cause === undefined) {
    return said;
  }
  const detail = budget.take()
    ? describe(cause, budget, depth + ONE_DETAIL)
    : MORE;
  return `${said}: ${detail}`;
};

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
  try {
    return describe(thrown, budgetForReport(), 0);
  } catch {
    // Even reading cause can throw for a custom error with a getter.
    return messageOf(thrown);
  }
};

/**
 * Runs a step whose failure must not end what runs it, such as the cleaning
 * up after work that is already done.
 * @param step - What to run.
 * @returns What the step threw, an error for a rejection with no reason,
 *   or undefined when the step ran through.
 */
const failureOf = async (step: () => Promise<unknown>): Promise<unknown> => {
  try {
    await step();
  } catch (error) {
    return error === undefined ? new Error("Rejected without a reason") : error;
  }
  return undefined;
};

export { failureOf, messageOf, reasonOf };
