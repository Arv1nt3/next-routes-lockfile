/**
 * Copies an object with some of its fields set, as a spread does, and keeps
 * its prototype. A config built from a class then keeps its methods for a
 * plugin that is applied after this package, while Next.js reads its fields
 * as it would from the original.
 * @param source - The object to copy.
 * @param fields - The fields to set on the copy.
 * @returns The copy.
 */
const withFields = <Value extends object>(
  source: Value,
  fields: object,
): Value => {
  const copy = { ...source, ...fields };
  Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(source));
  return copy;
};

export { withFields };
