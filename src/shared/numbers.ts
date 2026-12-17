// `Math.max(...values)` passes every item as an argument of its own, and a
// call takes only so many: a list of some hundred thousand items, such as the
// paths of a large route, overflows the stack. These go through the list
// once instead.

/**
 * Finds the largest of some numbers.
 * @param values - The numbers, any number of them.
 * @param floor - What to give when no value is larger, also for no values.
 * @returns The largest value, or `floor`.
 */
const largestOf = (values: readonly number[], floor: number): number => {
  let largest = floor;
  for (const value of values) {
    largest = Math.max(largest, value);
  }
  return largest;
};

/**
 * Finds the smallest of some numbers.
 * @param values - The numbers, any number of them.
 * @param ceiling - What to give when no value is smaller, also for no values.
 * @returns The smallest value, or `ceiling`.
 */
const smallestOf = (values: readonly number[], ceiling: number): number => {
  let smallest = ceiling;
  for (const value of values) {
    smallest = Math.min(smallest, value);
  }
  return smallest;
};

const HALF = 2;
const STEP = 1;

// The distance fits in a safe integer even when the sum of the endpoints
// does not. Each question halves the range, at most 53 questions for a safe
// integer limit.
const search = (
  low: number,
  high: number,
  passes: (value: number) => boolean,
): number => {
  if (low === high) {
    return low;
  }
  const middle = low + Math.ceil((high - low) / HALF);
  return passes(middle)
    ? search(middle, high, passes)
    : search(low, middle - STEP, passes);
};

/**
 * Finds the largest whole number up to a limit that passes a test, for a test
 * that every smaller number passes too. Halving the range asks the test only
 * about as many times as the limit has binary digits.
 * @param limit - The largest number to try, a nonnegative safe integer.
 * @param passes - The test.
 * @returns The largest number that passes, or 0 when no larger one does.
 */
const largestPassing = (
  limit: number,
  passes: (value: number) => boolean,
): number => search(0, limit, passes);

export { largestOf, largestPassing, smallestOf };
