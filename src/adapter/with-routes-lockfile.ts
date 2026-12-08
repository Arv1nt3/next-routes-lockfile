import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  settingOf,
} from "../shared/environment.js";
import { env } from "node:process";
import { isRecord } from "../shared/guards.js";

/** The part of a Next.js config that {@link withRoutesLockfile} reads. */
interface AdapterConfig {
  readonly adapterPath?: string | undefined;
  /** Next.js had `adapterPath` in here at first, and still reads it there. */
  readonly experimental?: object | undefined;
}

/**
 * A `next.config` that is a function: Next.js calls it with the phase of the
 * run and takes what it returns, or what that resolves to, as the config.
 */
type ConfigFunction<
  Context extends readonly unknown[],
  Config extends AdapterConfig,
> = (...context: Context) => Config | Promise<Config>;

// A config that is still on its way. Nothing here changes a promise, and the
// type says so.
type Promised<Config extends AdapterConfig> = Readonly<PromiseLike<Config>>;

// Every form in which a `next.config` may export its config.
type Exported =
  | AdapterConfig
  | ConfigFunction<readonly unknown[], AdapterConfig>
  | Promised<AdapterConfig>;

// The `experimental` part of a config that still names its adapter there.
interface OldPlace {
  readonly adapterPath: string;
}

const isOldPlace = (value: unknown): value is OldPlace =>
  isRecord(value) && typeof value["adapterPath"] === "string";

// The adapter is loaded later in this same process, so the environment is
// how it learns which adapter to wrap.
//
// Next.js copies `experimental.adapterPath` over `adapterPath` when a config
// has it, so that one counts first here too, and it is replaced there as
// well: left alone, Next.js would put the adapter of the project back.
const wrapAdapterOf = <Config extends AdapterConfig>(
  config: Config,
): Config => {
  const { experimental } = config;
  const oldPlace = isOldPlace(experimental) ? experimental : undefined;
  const adapter = oldPlace?.adapterPath ?? config.adapterPath;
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
  config: Promised<AdapterConfig>,
): Promise<AdapterConfig> => wrapAdapterOf(await config);

const wrapReturned =
  (
    source: ConfigFunction<readonly unknown[], AdapterConfig>,
  ): ConfigFunction<readonly unknown[], AdapterConfig> =>
  async (...context: readonly unknown[]): Promise<AdapterConfig> =>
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
 * @returns The config to export.
 */
function withRoutesLockfile<Config extends AdapterConfig>(
  config: Promised<Config>,
): PromiseLike<Config>;
function withRoutesLockfile<Config extends AdapterConfig>(
  config: Config,
): Config;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends AdapterConfig,
>(config: ConfigFunction<Context, Config>): ConfigFunction<Context, Config>;
function withRoutesLockfile(config: Exported): Exported {
  // An empty variable counts as one that is not set, as it does for the
  // adapter: the two must agree on whether a run is under way.
  if (settingOf(env, SNAPSHOT_FILE_VARIABLE) === undefined) {
    return config;
  }
  if (typeof config === "function") {
    return wrapReturned(config);
  }
  return "then" in config ? wrapPromised(config) : wrapAdapterOf(config);
}

export { withRoutesLockfile };
export type { AdapterConfig };
