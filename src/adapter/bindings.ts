import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  recorderPath,
  settingOf,
} from "../shared/environment.js";
import { isList, isRecord } from "../shared/guards.js";
import { CHECK_AGAIN } from "../shared/check-command.js";
import type { Environment } from "../shared/environment.js";
import { env } from "node:process";
import path from "node:path";

// Next.js rebuilds the config from its enumerable string keys, resolves
// adapterPath to import it, then passes the original string to modifyConfig.
// Encode the array index as a fixed width sequence of equivalent directory
// steps. Each bit is a current directory or an empty path component. Any
// shortening, even partial, makes a path invalid instead of selecting a
// different target. A JavaScript array index always fits in 32 bits.
const INDEX_BITS = 32;
const BINARY = 2;
const entryName = (index: number, root = ADAPTER_PATH): string => {
  const identity = index
    .toString(BINARY)
    .padStart(INDEX_BITS, "0")
    .replaceAll("0", `.${path.sep}`)
    .replaceAll("1", path.sep + path.sep);
  return `${path.dirname(path.resolve(root))}${path.sep}${identity}adapter.js`;
};
const CONFIGURED_PATH: string = entryName(0);

const INVALID = `The selected adapter cannot be identified. Wrap the final exported config with \`withRoutesLockfile\`. ${CHECK_AGAIN}`;

// All copies of the wrapper in this process share these names.
const bindingsOf = (environment: Environment): readonly string[] => {
  const encoded = settingOf(environment, BINDINGS_VARIABLE);
  if (encoded === undefined) {
    return [];
  }
  const values: unknown = JSON.parse(encoded);
  if (!isList(values) || !values.every((value) => typeof value === "string")) {
    throw new Error(INVALID);
  }
  return values;
};

const registered = (
  target: string,
  root: string,
  names: readonly string[],
): string | undefined => {
  // A project may mirror the adapter that came from its own environment.
  if (
    target === recorderPath(root) &&
    settingOf(env, INNER_ADAPTER_VARIABLE) !== undefined
  ) {
    return target;
  }
  for (const [index, name] of names.entries()) {
    const key = entryName(index, root);
    if (target === key || target === name) {
      return key;
    }
  }
  return undefined;
};

/**
 * Presents the original Next defaults to a factory, including an absent
 * adapter when the CLI supplied the first one.
 * @param args - The invocation arguments from Next.
 * @returns Arguments that preserve the factory's own adapter selection.
 */
const factoryArguments = (args: readonly unknown[]): readonly unknown[] => {
  const [phase, context, ...rest] = args;
  if (!isRecord(context) || !isRecord(context["defaultConfig"])) {
    return args;
  }
  const config = context["defaultConfig"];
  const root = settingOf(env, ADAPTER_PATH_VARIABLE) ?? ADAPTER_PATH;
  if (config["adapterPath"] !== recorderPath(root)) {
    return args;
  }
  const defaultConfig = {
    ...config,
    adapterPath: settingOf(env, INNER_ADAPTER_VARIABLE),
  };
  return [phase, { ...context, defaultConfig }, ...rest];
};

/**
 * Binds a recorder path to one target, even when two plugins wrap the
 * same config with different physical copies of this package.
 * @param target - The adapter that Next.js would load.
 * @returns A recorder path for the config.
 */
const registerAdapter = (target: string): string => {
  const names = bindingsOf(env);
  const root = settingOf(env, ADAPTER_PATH_VARIABLE) ?? ADAPTER_PATH;
  const known = registered(target, root, names);
  if (known !== undefined) {
    return known;
  }
  // A later wrapper must also reject a spelling that lost its identity.
  if (path.relative(target, root) === "") {
    throw new Error(INVALID);
  }
  env[BINDINGS_VARIABLE] = JSON.stringify([...names, target]);
  return entryName(names.length, root);
};

/**
 * Looks up the original target using the path retained in the normalized
 * configuration, including when a plugin explicitly reads just that field.
 * @param environment - The variables of the build.
 * @param selected - The path that Next.js actually chose.
 * @returns The original module specifier, or no adapter for an ordinary app.
 */
const selectedAdapter = (
  environment: Environment,
  selected: unknown,
): string | undefined => {
  const names = bindingsOf(environment);
  const root = settingOf(environment, ADAPTER_PATH_VARIABLE) ?? ADAPTER_PATH;
  for (const [index, name] of names.entries()) {
    if (selected === entryName(index, root)) {
      return name;
    }
  }
  if (selected === recorderPath(root)) {
    return settingOf(environment, INNER_ADAPTER_VARIABLE);
  }
  throw new Error(INVALID);
};
export {
  CONFIGURED_PATH,
  bindingsOf,
  factoryArguments,
  registerAdapter,
  selectedAdapter,
};
