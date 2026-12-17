/**
 * Keeps computed fields bound to the receiver that supplies their inputs.
 * @param source - The config or configuration factory.
 * @returns Descriptors of its own fields, including plugin metadata.
 */
const propertiesOf = (source: object): PropertyDescriptorMap => {
  const all = Object.getOwnPropertyDescriptors(source);
  for (const descriptor of Object.values(all)) {
    if (descriptor.get !== undefined) {
      descriptor.get = descriptor.get.bind(source);
    }
  }
  return all;
};

/**
 * Copies an object with some of its fields set, as a spread does, and keeps
 * its prototype. A config built from a class then keeps its methods for a
 * plugin that is applied after this package, while Next.js reads its fields
 * as it would from the original.
 * @param source - The object to copy.
 * @param fields - The fields to set on the copy.
 * @returns The copy.
 */
function withFields<Value extends object>(source: Value, fields: object): Value;
function withFields(source: object, fields: object): object {
  const all = propertiesOf(source);
  const copy = Object.defineProperties(
    {},
    { ...all, ...Object.getOwnPropertyDescriptors(fields) },
  );
  Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(source));
  return copy;
}

// Defining a field avoids calling a setter that validates another adapter
// or writes through to plugin state. A sealed writable field may still take
// a value, but its descriptor flags cannot change.
const takes = (target: object, name: string, value: unknown): boolean =>
  Reflect.defineProperty(target, name, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  }) || Reflect.defineProperty(target, name, { value });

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

export { propertiesOf, setFields, withFields };
