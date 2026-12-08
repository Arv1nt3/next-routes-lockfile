import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "./environment.js";
import { env } from "node:process";

/** The part of a Next.js config that {@link withRoutesLock} reads. */
interface AdapterConfig {
  readonly adapterPath?: string | undefined;
}

/**
 * Lets next-routes-lock record routes in a project whose `next.config` sets
 * `adapterPath`.
 *
 * Next.js prefers the adapter of the config over the one the command line
 * adds, so the command line cannot step in by itself. Wrapped like this, the
 * config points at the next-routes-lock adapter while `check` or `update`
 * runs, and that adapter hands every hook on to yours. In any other build the
 * config is returned untouched.
 * @example
 * // next.config.ts
 * import { withRoutesLock } from "next-routes-lock";
 *
 * export default withRoutesLock({ adapterPath: require.resolve("./adapter.js") });
 * @param config - The Next.js config.
 * @returns The config to export.
 */
const withRoutesLock = <Config extends AdapterConfig>(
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

export { withRoutesLock };
export type { AdapterConfig };
