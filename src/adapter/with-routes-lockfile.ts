import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  settingOf,
} from "../shared/environment.js";
import { env } from "node:process";
import { isRecord } from "../shared/guards.js";
import { setFields } from "../shared/objects.js";
import { types } from "node:util";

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

// Whether the type of an adapter path admits only some strings, such as one
// literal, so that the path of another adapter would not fit it.
type IsNarrow<Path> = string extends NonNullable<Path> ? false : true;

// Whether a config types an adapter path, at the top or under
// `experimental`, narrower than any string.
type HasNarrowPath<Config> = Config extends {
  readonly adapterPath?: infer Path;
  readonly experimental?: infer Experimental;
}
  ? IsNarrow<Path> extends true
    ? true
    : HasNarrowPath<Experimental>
  : false;

// A config with every adapter path in it typed as any string.
type WidePaths<Config> = {
  [Key in keyof Config]: Key extends "adapterPath"
    ? AnyPath<Config[Key]>
    : Key extends "experimental"
      ? Wrapped<Config[Key]>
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
      : HasNarrowPath<Config> extends true
        ? WidePaths<Config>
        : Config;

// Every form in which a `next.config` may export its config. Any object is a
// config: the two fields that are read here are looked up, so a config typed
// as Next.js types it, which has neither, is taken as it is.
type Exported =
  | object
  | ConfigFunction<readonly unknown[], object>
  | Readonly<PromiseLike<object>>;

// The `experimental` part of a config that still names its adapter there.
interface OldPlace {
  readonly adapterPath: string;
}

type Then = (...parameters: readonly unknown[]) => unknown;

// Any function is taken for a config function: Next.js calls whatever
// function the config file exports.
const isConfigFunction = (
  config: Exported,
): config is ConfigFunction<readonly unknown[], object> =>
  typeof config === "function";

const isThen = (value: unknown): value is Then => typeof value === "function";

const isOldPlace = (value: unknown): value is OldPlace =>
  isRecord(value) && typeof value["adapterPath"] === "string";

const adapterPathOf = (config: object): string | undefined => {
  const path: unknown = Reflect.get(config, "adapterPath");
  return typeof path === "string" ? path : undefined;
};

// The adapter is loaded later in this same process, so the environment is
// how it learns which adapter to wrap.
//
// Next.js copies `experimental.adapterPath` over `adapterPath` when a config
// has it, so that one counts first here too, and it is replaced there as
// well: left alone, Next.js would put the adapter of the project back.
//
// A config that the app and a plugin both wrap already names this adapter
// the second time. The adapter it wraps is still the one the first wrap saw.
//
// The config gets the path of this adapter set on it, not on a copy: a plugin
// applied later may call a method of a config built from a class, and the
// method may read what only the object itself holds. This happens only in a
// build that `check` or `update` started.
const wrapAdapterOf = <Config extends object>(config: Config): Config => {
  const experimental: unknown = Reflect.get(config, "experimental");
  const oldPlace = isOldPlace(experimental) ? experimental : undefined;
  const adapter = oldPlace?.adapterPath ?? adapterPathOf(config);
  if (adapter === undefined || adapter === ADAPTER_PATH) {
    return config;
  }
  env[INNER_ADAPTER_VARIABLE] = adapter;
  return setFields(config, {
    adapterPath: ADAPTER_PATH,
    ...(oldPlace === undefined
      ? {}
      : { experimental: setFields(oldPlace, { adapterPath: ADAPTER_PATH }) }),
  });
};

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
const wrapConfig = (config: object): object => {
  const then: unknown = Reflect.get(config, "then");
  return isThen(then) ? wrapPromised(config, then) : wrapAdapterOf(config);
};

const wrapAsyncReturned =
  (
    source: ConfigFunction<readonly unknown[], object>,
  ): ConfigFunction<readonly unknown[], object> =>
  async (...context: readonly unknown[]): Promise<unknown> =>
    wrapResolved(await source(...context));

const wrapPlainReturned =
  (
    source: ConfigFunction<readonly unknown[], object>,
  ): ConfigFunction<readonly unknown[], object> =>
  (...context: readonly unknown[]): object =>
    wrapConfig(source(...context));

// A function stays a function of the same kind, `async` or not, for a plugin
// that looks at it.
const wrapReturned = (
  source: ConfigFunction<readonly unknown[], object>,
): ConfigFunction<readonly unknown[], object> =>
  types.isAsyncFunction(source)
    ? wrapAsyncReturned(source)
    : wrapPlainReturned(source);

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
 * @returns The config to export, in the same form. Its type is the type it
 *   was given, except that an adapter path is any string.
 */
function withRoutesLockfile<Config extends object>(
  config: Readonly<Promise<Config>>,
): Promise<Wrapped<Config>>;
function withRoutesLockfile<Config extends object>(
  config: Readonly<PromiseLike<Config>>,
): PromiseLike<Wrapped<Config>>;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends object,
>(
  config: (...context: Context) => Promise<Config>,
): (...context: Context) => Promise<Wrapped<Config>>;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends object,
>(
  config: (...context: Context) => Readonly<PromiseLike<Config>>,
): (...context: Context) => PromiseLike<Wrapped<Config>>;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends object,
>(
  config: (...context: Context) => Config,
): (...context: Context) => Wrapped<Config>;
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
