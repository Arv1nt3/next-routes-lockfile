import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { env } from "node:process";

/** The part of a Next.js config that {@link withRoutesLockfile} reads. */
interface AdapterConfig {
  readonly adapterPath?: string | undefined;
}

/**
 * A `next.config` that is a function: Next.js calls it with the phase of the
 * run and takes what it returns, or what that resolves to, as the config.
 */
type ConfigFunction<
  Context extends readonly unknown[],
  Config extends AdapterConfig,
> = (...context: Context) => Config | Promise<Config>;

// The adapter is loaded later in this same process, so the environment is
// how it learns which adapter to wrap.
const wrapAdapterOf = <Config extends AdapterConfig>(
  config: Config,
): Config => {
  if (config.adapterPath === undefined) {
    return config;
  }
  env[INNER_ADAPTER_VARIABLE] = config.adapterPath;
  return { ...config, adapterPath: ADAPTER_PATH };
};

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
 * @param config - The Next.js config, or the function that returns it.
 * @returns The config to export.
 */
function withRoutesLockfile<Config extends AdapterConfig>(
  config: Config,
): Config;
function withRoutesLockfile<
  Context extends readonly unknown[],
  Config extends AdapterConfig,
>(config: ConfigFunction<Context, Config>): ConfigFunction<Context, Config>;
function withRoutesLockfile(
  config: AdapterConfig | ConfigFunction<readonly unknown[], AdapterConfig>,
): AdapterConfig | ConfigFunction<readonly unknown[], AdapterConfig> {
  if (env[SNAPSHOT_FILE_VARIABLE] === undefined) {
    return config;
  }
  return typeof config === "function"
    ? async (...context: readonly unknown[]): Promise<AdapterConfig> =>
        wrapAdapterOf(await config(...context))
    : wrapAdapterOf(config);
}

export { withRoutesLockfile };
export type { AdapterConfig };
