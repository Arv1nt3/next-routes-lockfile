import { setFields, withFields } from "../shared/objects.js";
import { isRecord } from "../shared/guards.js";
import { registerAdapter } from "./bindings.js";

interface Replacement<Value> {
  readonly active: boolean;
  readonly value: Value;
}
type Transform = (value: unknown, isolate: boolean) => Replacement<unknown>;
type Read = () => unknown;

// Next clones only plain objects. Its clone promotes non-enumerable
// data fields, while class instances keep their descriptors and private data.
const isPlain = (source: object): boolean => {
  const parent = Reflect.getPrototypeOf(source);
  return parent === Object.prototype || !isRecord(parent);
};

// Next does not consult hidden getters when reducing a config to its
// visible options. A plugin that reads one explicitly still needs the
// recorder path. Keep the receiver of inherited private accessors.
const hiddenOf = (source: object, key: string): Read | undefined => {
  const own = Reflect.getOwnPropertyDescriptor(source, key);
  const parent = Reflect.getPrototypeOf(source);
  if (own === undefined && isRecord(parent) && Reflect.has(parent, key)) {
    return (): unknown => Reflect.get(parent, key, source);
  }
  if (own?.enumerable === false) {
    const read = own.get;
    if (read !== undefined) {
      return (): unknown => Reflect.apply(read, source, []);
    }
    return isPlain(source) ? undefined : (): unknown => own.value;
  }
  return undefined;
};

const deferred = (source: object, key: string, get: Read): object => {
  const descriptor = {
    configurable: true,
    get,
  };
  if (Reflect.defineProperty(source, key, descriptor)) {
    return source;
  }
  return withFields(source, Object.defineProperty({}, key, descriptor));
};

// An option computed from this.adapterPath or this.experimental must
// continue to see the project's values even on a descriptor-preserving copy.
const hasGetters = (source: object): boolean =>
  isPlain(source) &&
  Object.values(Object.getOwnPropertyDescriptors(source)).some(
    (field: Readonly<PropertyDescriptor>) => field.get !== undefined,
  );

const replace = (source: object, key: string, value: unknown): object => {
  const hidden =
    Reflect.getOwnPropertyDescriptor(source, key)?.enumerable === false;
  const wrapped = hasGetters(source)
    ? withFields(source, { [key]: value })
    : setFields(source, { [key]: value });
  if (hidden) {
    Reflect.defineProperty(wrapped, key, { enumerable: false });
  }
  return wrapped;
};

const mapped = (
  source: object,
  key: string,
  transform: Transform,
): Replacement<object> => {
  const hidden = hiddenOf(source, key);
  if (hidden !== undefined) {
    return {
      active: false,
      value: deferred(
        source,
        key,
        (): unknown => transform(hidden(), false).value,
      ),
    };
  }
  const previous: unknown = Reflect.get(source, key);
  const { active, value } = transform(previous, hasGetters(source));
  return {
    active,
    value: previous === value ? source : replace(source, key, value),
  };
};

const adapter: Transform = (value) =>
  typeof value === "string"
    ? { active: true, value: registerAdapter(value) }
    : { active: false, value };
const experimental: Transform = (value, isolate) =>
  isRecord(value)
    ? mapped(
        isolate && isPlain(value) ? withFields(value, {}) : value,
        "adapterPath",
        adapter,
      )
    : { active: false, value };

/**
 * Wraps the effective adapter, preserving an explicit read of a hidden
 * option even when a different visible field wins in a plain config.
 * @param source - The user's config.
 * @returns The config that points its adapter at the recorder.
 */
const wrapAdapterOf = (source: object): object => {
  const legacy = mapped(source, "experimental", experimental);
  return legacy.active
    ? legacy.value
    : mapped(legacy.value, "adapterPath", adapter).value;
};
export { wrapAdapterOf };
