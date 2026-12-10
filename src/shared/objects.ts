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

// Sets a field as an assignment does. An object may refuse the assignment, as
// one whose class has a getter for the field and no setter does, or keep
// another value. It then gets a field of its own in place of the getter, the
// field that an assignment makes on other objects. A frozen object takes none.
const takes = (target: object, name: string, value: unknown): boolean =>
  (Reflect.set(target, name, value) && Reflect.get(target, name) === value) ||
  Reflect.defineProperty(target, name, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });

/**
 * Sets some fields of an object, as an assignment does, so that it stays the
 * object it is: a copy would lose its getters, the fields that a spread leaves
 * out, and the private fields that its methods read, which only the object
 * itself holds. An object that does not take every field, such as a frozen
 * one, is copied with `withFields` instead.
 * @param target - The object to set the fields on.
 * @param fields - The fields to set.
 * @returns The object, or a copy of it when it did not take the fields.
 */
const setFields = <Value extends object>(
  target: Value,
  fields: Readonly<Record<string, unknown>>,
): Value => {
  const isTaken = Object.keys(fields).every((name) =>
    takes(target, name, fields[name]),
  );
  return isTaken ? target : withFields(target, fields);
};

export { setFields, withFields };
