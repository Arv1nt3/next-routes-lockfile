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
 * @param config - The Next.js config.
 * @returns The config to export.
 */
const withRoutesLockfile = <Config extends AdapterConfig>(
  config: Config,
): Config => {
  if (
    env[SNAPSHOT_FILE_VARIABLE] === undefined ||
    config.adapterPath === undefined
  ) {
    return config;
  }
  // The adapter is loaded later in this same process, so the environment is
  // how it learns which adapter to wrap.
  env[INNER_ADAPTER_VARIABLE] = config.adapterPath;
  return { ...config, adapterPath: ADAPTER_PATH };
};

export { withRoutesLockfile };
export type { AdapterConfig };
