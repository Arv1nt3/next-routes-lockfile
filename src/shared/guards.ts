/**
 * Tells whether a value is an object, so its properties can be read. Used on
 * values that come from outside: a module someone else wrote, parsed JSON.
 * @param value - Anything.
 * @returns Whether the value is a non-null object.
 */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/**
 * Tells whether a value is a list, without trusting what it holds.
 * @param value - Anything.
 * @returns Whether the value is an array.
 */
const isList = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value);

export { isList, isRecord };
