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

/**
 * Tells whether a value maps names to values, as `{ … }` does in JSON. A list
 * is an object too, but its names are only its positions.
 * @param value - Anything.
 * @returns Whether the value is a non-null object that is not an array.
 */
const isMapping = (
  value: unknown,
): value is Readonly<Record<string, unknown>> =>
  isRecord(value) && !isList(value);

/**
 * Tells whether a value is the name of a route or of a path, which starts
 * with `/` wherever Next.js writes one. A raw NUL or a lone surrogate
 * cannot name a build file. A percent escape remains ordinary text.
 * @param value - Anything.
 * @returns Whether the value is a well-formed route name.
 */
const isRouteName = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/") &&
  value.isWellFormed() &&
  !value.includes("\u0000");

export { isList, isMapping, isRecord, isRouteName };
