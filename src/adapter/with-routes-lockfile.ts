import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  settingOf,
} from "../shared/environment.js";
import { env } from "node:process";
import { isRecord } from "../shared/guards.js";

/**
 * A `next.config` that is a function: Next.js calls it with the phase of the
 * run and takes what it returns, or what that resolves to, as the config.
 */
type ConfigFunction<
  Context extends readonly unknown[],
  Config extends object,
> = (...context: Context) => Config | Promise<Config>;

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

// Any function is taken for a config function: Next.js calls whatever
// function the config file exports.
const isConfigFunction = (
  config: Exported,
): config is ConfigFunction<readonly unknown[], object> =>
  typeof config === "function";

const isPromised = (config: object): config is Readonly<PromiseLike<object>> =>
  "then" in config;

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
const wrapAdapterOf = <Config extends object>(config: Config): Config => {
  const experimental: unknown = Reflect.get(config, "experimental");
  const oldPlace = isOldPlace(experimental) ? experimental : undefined;
  const adapter = oldPlace?.adapterPath ?? adapterPathOf(config);
  if (adapter === undefined) {
    return config;
  }
  env[INNER_ADAPTER_VARIABLE] = adapter;
  return {
    ...config,
    adapterPath: ADAPTER_PATH,
    ...(oldPlace === undefined
      ? {}
      : { experimental: { ...oldPlace, adapterPath: ADAPTER_PATH } }),
  };
};

const wrapPromised = async (
  config: Readonly<PromiseLike<object>>,
): Promise<object> => wrapAdapterOf(await config);

const wrapReturned =
  (
    source: ConfigFunction<readonly unknown[], object>,
  ): ConfigFunction<readonly unknown[], object> =>
  async (...context: readonly unknown[]): Promise<object> =>
    wrapAdapterOf(await source(...context));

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
 * @returns The config to export, of the same type.
 */
function withRoutesLockfile<Config extends object>(
  config: Readonly<Promise<Config>>,
): Promise<Config>;
function withRoutesLockfile<Config extends object>(
  config: Readonly<PromiseLike<Config>>,
): PromiseLike<Config>;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends object,
>(
  config: (...context: Context) => Promise<Config>,
): (...context: Context) => Promise<Config>;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends object,
>(config: ConfigFunction<Context, Config>): ConfigFunction<Context, Config>;
function withRoutesLockfile<Config extends object>(config: Config): Config;
function withRoutesLockfile(config: Exported): Exported {
  // An empty variable counts as one that is not set, as it does for the
  // adapter: the two must agree on whether a run is under way.
  if (settingOf(env, SNAPSHOT_FILE_VARIABLE) === undefined) {
    return config;
  }
  if (isConfigFunction(config)) {
    return wrapReturned(config);
  }
  return isPromised(config) ? wrapPromised(config) : wrapAdapterOf(config);
}

export { withRoutesLockfile };
