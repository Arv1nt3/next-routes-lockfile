import { SNAPSHOT_FILE_VARIABLE, settingOf } from "../shared/environment.js";
import { env } from "node:process";
import { factoryArguments } from "./bindings.js";
import { isRecord } from "../shared/guards.js";
import { propertiesOf } from "../shared/objects.js";
import { types } from "node:util";
import { wrapAdapterOf } from "./config-fields.js";

/**
 * A `next.config` that is a function: Next.js calls it with the phase of the
 * run and takes what it returns, or what that resolves to, as the config.
 */
type ConfigFunction<
  Context extends readonly unknown[],
  Config extends object,
> = (...context: Context) => Config | Promise<Config>;

// A path that a run may replace with the path of another adapter.
type AnyPath<Path> = Path extends string ? string : Path;

// Inspect only the two positions that Next.js reads. A plugin may itself
// be the type of its experimental property.
type Narrow<Config> = Config extends unknown
  ? "adapterPath" extends keyof Config
    ? string extends Config["adapterPath"]
      ? false
      : true
    : false
  : never;

type Legacy<Config> = "experimental" extends keyof Config
  ? Narrow<Config["experimental"]>
  : false;

type WidenOption<Options> = Options extends unknown
  ? Narrow<Options> extends true
    ? {
        [Key in keyof Options]: "adapterPath" extends Key
          ? AnyPath<Options[Key]>
          : Options[Key];
      }
    : Options
  : never;

type WidePaths<Config> = {
  [Key in keyof Config]: string extends Key
    ? AnyPath<WidenOption<Config[Key]>>
    : Key extends "experimental"
      ? WidenOption<Config[Key]>
      : Key extends "adapterPath"
        ? AnyPath<Config[Key]>
        : Config[Key];
};

/**
 * A config as `withRoutesLockfile` returns it: of the type it was given,
 * except that an adapter path, also one under `experimental`, is any string.
 * During `check` and `update` it names the adapter of next-routes-lockfile.
 * A promise gives such a config. A type whose adapter paths take any string
 * already, as in `NextConfig`, stays the type it is, so that the instance of
 * a class with private fields is still of that class.
 */
type Wrapped<Config> =
  Config extends Promise<infer Value>
    ? Promise<Wrapped<Value>>
    : Config extends PromiseLike<infer Value>
      ? PromiseLike<Wrapped<Value>>
      : true extends Narrow<Config> | Legacy<Config>
        ? WidePaths<Config>
        : Config;

// Every form in which a `next.config` may export its config. Any object is a
// config: the two fields that are read here are looked up, so a config typed
// as Next.js types it, which has neither, is taken as it is.
type Exported =
  | object
  | ConfigFunction<readonly unknown[], object>
  | Readonly<PromiseLike<object>>;

type Then = (...parameters: readonly unknown[]) => unknown;

// Any function is taken for a config function: Next.js calls whatever
// function the config file exports.
const isConfigFunction = (
  config: Exported,
): config is ConfigFunction<readonly unknown[], object> =>
  typeof config === "function";

const isThen = (value: unknown): value is Then => typeof value === "function";

// A config resolves to an object. Anything else is left for Next.js to take
// or refuse.
const wrapResolved = (resolved: unknown): unknown =>
  isRecord(resolved) ? wrapAdapterOf(resolved) : resolved;

// Resolves a config the way `await` does, with the `then` that was read
// once: a getter may give another value the next time. As a promise does, it
// calls `then` in a later job, after the caller has the promise back, and
// takes the first result: a throw after the config was given changes nothing.
const wrapPromised = async (config: object, then: Then): Promise<unknown> => {
  const { promise, reject, resolve } = Promise.withResolvers<unknown>();
  queueMicrotask(() => {
    try {
      Reflect.apply(then, config, [resolve, reject]);
    } catch (error: unknown) {
      reject(error);
    }
  });
  return wrapResolved(await promise);
};

// Next.js awaits the config, and `await` takes an object for a promise only
// when its `then` can be called. A promise stays a promise and a config stays
// a config, so a config function that returns its config at once still does.
const wrapPromise = async (
  promise: Readonly<Promise<unknown>>,
): Promise<unknown> => wrapResolved(await promise);

const wrapConfig = (config: object): object => {
  if (types.isPromise(config)) {
    return wrapPromise(config);
  }
  try {
    const then: unknown = Reflect.get(config, "then");
    if (isThen(then)) {
      return wrapPromised(config, then);
    }
  } catch (error) {
    const { promise, reject } = Promise.withResolvers<never>();
    reject(error);
    return promise;
  }
  return wrapAdapterOf(config);
};

// Preserve plugin metadata and the receiver of factory methods. The type
// and runtime both distinguish an async factory from one that happens to
// return a promise.
const wrapReturned = (
  source: ConfigFunction<readonly unknown[], object>,
): ConfigFunction<readonly unknown[], object> => {
  const wrapped = types.isAsyncFunction(source)
    ? async function wrappedAsync(
        this: unknown,
        ...args: readonly unknown[]
      ): Promise<unknown> {
        return wrapResolved(
          await Reflect.apply(source, this, factoryArguments(args)),
        );
      }
    : function wrappedPlain(
        this: unknown,
        ...args: readonly unknown[]
      ): object {
        return wrapConfig(Reflect.apply(source, this, factoryArguments(args)));
      };
  Reflect.setPrototypeOf(wrapped, Reflect.getPrototypeOf(source));
  return Object.defineProperties(wrapped, propertiesOf(source));
};

// A factory can be decorated by a plugin or overload its synchronous and
// asynchronous forms. Widen their return values independently.
type Factory<Source> = Source extends {
  (this: infer ReceiverOne, ...args: infer First): infer One;
  (this: infer ReceiverTwo, ...args: infer Second): infer Two;
  (this: infer ReceiverThree, ...args: infer Third): infer Three;
}
  ? [Wrapped<One>, Wrapped<Two>, Wrapped<Three>] extends [One, Two, Three]
    ? Source
    : {
        (this: ReceiverOne, ...args: First): Wrapped<One>;
        (this: ReceiverTwo, ...args: Second): Wrapped<Two>;
        (this: ReceiverThree, ...args: Third): Wrapped<Three>;
      } & Pick<Source, keyof Source>
  : never;

/**
 * Lets next-routes-lockfile record routes in a project whose `next.config` sets
 * `adapterPath`.
 *
 * Next.js prefers the adapter of the config over the one the command line
 * adds, so the command line cannot step in by itself. Wrapped like this, the
 * config points at the next-routes-lockfile adapter while `check` or `update`
 * runs, and that adapter hands every hook on to yours. In any other build the
 * config is returned untouched.
 * @example
 * // next.config.mjs
 * import { fileURLToPath } from "node:url";
 * import { withRoutesLockfile } from "next-routes-lockfile";
 *
 * export default withRoutesLockfile({
 *   adapterPath: fileURLToPath(new URL("./my-adapter.mjs", import.meta.url)),
 * });
 * @param config - The Next.js config, a promise of it, or the function that
 *   returns it.
 * @returns The config to export, in the same form. Literal adapter paths widen
 *   to string. For generic or heavily overloaded factories, declare paths as
 *   string to retain the factory's call signatures.
 */
function withRoutesLockfile<Config extends object>(
  config: Readonly<Promise<Config>>,
): Promise<Wrapped<Config>>;
function withRoutesLockfile<Config extends object>(
  config: Readonly<PromiseLike<Config>>,
): PromiseLike<Wrapped<Config>>;
function withRoutesLockfile<
  Source extends (...args: readonly never[]) => object,
>(config: Source): Factory<Source>;
function withRoutesLockfile<Config extends object>(
  config: Config,
): Wrapped<Config>;
function withRoutesLockfile(config: Exported): Exported {
  // An empty variable counts as one that is not set, as it does for the
  // adapter: the two must agree on whether a run is under way.
  if (settingOf(env, SNAPSHOT_FILE_VARIABLE) === undefined) {
    return config;
  }
  return isConfigFunction(config) ? wrapReturned(config) : wrapConfig(config);
}

export { withRoutesLockfile };
