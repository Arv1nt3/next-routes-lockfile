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

export { largestOf, smallestOf };
