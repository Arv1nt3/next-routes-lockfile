import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  settingOf,
} from "../shared/environment.js";
import type { BuildContext } from "./read-build.js";
import type { Environment } from "../shared/environment.js";
import type { Recording } from "./record-routes.js";
import { createRequire } from "node:module";
import { isRecord } from "../shared/guards.js";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { recordRoutes } from "./record-routes.js";
import { withFields } from "../shared/objects.js";

/**
 * A Next.js adapter that records the routes of a build. Everything else it is
 * asked for comes from the adapter it wraps.
 */
interface Adapter {
  readonly [member: string]: unknown;
  /** The name of the adapter it wraps, or its own when it wraps none. */
  readonly name: string;
  readonly onBuildComplete: (context: BuildContext) => Promise<void>;
}

/** Where the adapter is loaded. */
interface Place {
  /** The command line of the process, as `process.argv` holds it. */
  readonly argv: readonly string[];
  /** The folder that the build runs in. */
  readonly cwd: string;
  /**
   * The files of the CommonJS modules loaded so far in the process, among
   * them the module of Next.js that imports this adapter.
   */
  readonly loaded: readonly string[];
  /** The absolute path of the module of this adapter. */
  readonly self: string;
}

type Hook = (...parameters: readonly unknown[]) => unknown;

const ADAPTER_NAME = "next-routes-lockfile";
// Stands in for the wrapped adapter when there is none.
const NO_ADAPTER: object = {};
// The module of Next.js that imports an adapter when it reads the config.
const NEXT_CONFIG_MODULE = ["next", "dist", "server", "config.js"];

// One run of the command line asks the adapter for the routes of one app.
const recordingOf = (
  environment: Environment,
  place: Place,
): Recording | undefined => {
  const projectDir = settingOf(environment, PROJECT_DIR_VARIABLE);
  const snapshotFile = settingOf(environment, SNAPSHOT_FILE_VARIABLE);
  return projectDir === undefined || snapshotFile === undefined
    ? undefined
    : { command: place.argv, projectDir, snapshotFile };
};

const isHook = (value: unknown): value is Hook => typeof value === "function";

// An adapter is an object with hooks. A function can carry hooks as well: a
// class with static methods is one.
const isAdapter = (value: unknown): value is object =>
  isRecord(value) || isHook(value);

const hasDefault = (loaded: Readonly<Record<string, unknown>>): boolean =>
  Boolean(loaded["default"]);

// Next.js takes the default export of an adapter module, or the module itself
// when it has none, or one that counts as false. The wrapped adapter must load
// the same way.
const unwrapDefault = (loaded: unknown): unknown =>
  isRecord(loaded) && hasDefault(loaded) ? loaded["default"] : loaded;

// Two spellings of one path, on Windows also in another case, are one file.
const isSameFile = (one: string, other: string): boolean =>
  path.relative(one, other) === "";

const isNextConfigModule = (file: string): boolean =>
  file.endsWith(path.join(path.sep, ...NEXT_CONFIG_MODULE));

// Next.js looks an adapter up with `require.resolve` in its own modules, so a
// package name finds the copy installed beside the Next.js that runs the
// build, whatever folder the build runs in: in a monorepo the root may hold
// another copy. The wrapped adapter is looked up from the same module. Each
// build of a run that builds several apps loads its own Next.js and finds its
// own adapter. Without that module, which a build always loads, the folder
// of the build stands in for it.
const lookupBaseOf = ({ cwd, loaded }: Place): string =>
  loaded.find((file) => isNextConfigModule(file)) ??
  path.join(cwd, "package.json");

// A specifier that cannot be found fails the build, as it would without
// next-routes-lockfile in between.
//
// This adapter is never the one it wraps. A module that imports itself while
// it loads waits for itself, and Node.js then ends the build without an error
// and without having built anything.
const loadInner = async (specifier: string, place: Place): Promise<object> => {
  const file = createRequire(lookupBaseOf(place)).resolve(specifier);
  if (isSameFile(file, place.self)) {
    return NO_ADAPTER;
  }
  const adapter = unwrapDefault(await import(pathToFileURL(file).href));
  return isAdapter(adapter) ? adapter : NO_ADAPTER;
};

// Reads a member of the wrapped adapter. A hook is handed out tied to that
// adapter, so it runs as it would without next-routes-lockfile in between:
// an adapter may be an instance of a class, with state and private fields
// that only the instance itself can reach.
const memberOf = (inner: object, name: string | symbol): unknown => {
  const member: unknown = Reflect.get(inner, name, inner);
  return isHook(member)
    ? (...parameters: readonly unknown[]): unknown =>
        Reflect.apply(member, inner, parameters)
    : member;
};

// An adapter may hand the end of the build to another one: its
// `modifyConfig` returns a config whose `adapterPath` names that adapter, and
// Next.js loads that one when the build is complete. The config keeps naming
// this adapter, so that the routes are still recorded, and the adapter it
// named ends the build. A config that names no adapter leaves none to end it.
const modifyConfigOf = (
  inner: object,
  place: Place,
  handOff: (adapter: object) => void,
): unknown => {
  const hook = memberOf(inner, "modifyConfig");
  if (!isHook(hook)) {
    return hook;
  }
  return async (
    config: object,
    ...rest: readonly unknown[]
  ): Promise<unknown> => {
    const own: unknown = Reflect.get(config, "adapterPath");
    const modified: unknown = await hook(config, ...rest);
    if (!isRecord(modified) || modified["adapterPath"] === own) {
      return modified;
    }
    const named = modified["adapterPath"];
    handOff(
      typeof named === "string" ? await loadInner(named, place) : NO_ADAPTER,
    );
    return withFields(modified, { adapterPath: own });
  };
};

// The wrapped adapter is consulted on every read, not copied: a copy would
// miss what it inherits and what it sets later. The proxy stands on an object
// of its own, because a proxy of the adapter itself could not answer
// `onBuildComplete` differently when the adapter is frozen.
const wrap = (
  inner: object,
  recording: Recording | undefined,
  place: Place,
): Adapter => {
  // The adapter whose hooks end the build.
  let finisher = inner;
  const handOff = (adapter: object): void => {
    finisher = adapter;
  };
  const own: Adapter = {
    name: ADAPTER_NAME,
    onBuildComplete: async (context: BuildContext): Promise<void> => {
      if (recording !== undefined) {
        await recordRoutes(context, recording);
      }
      const hook = memberOf(finisher, "onBuildComplete");
      if (isHook(hook)) {
        await hook(context);
      }
    },
  };
  return new Proxy(own, {
    get: (target, name): unknown => {
      if (name === "onBuildComplete") {
        return target.onBuildComplete;
      }
      if (name === "modifyConfig") {
        return modifyConfigOf(inner, place, handOff);
      }
      const member = memberOf(finisher, name);
      return name === "name" ? (member ?? target.name) : member;
    },
  });
};

/**
 * Creates the adapter that Next.js loads during a build started by the
 * command line. It records the routes of the build and hands everything else
 * on to the adapter that was configured before, if there was one.
 *
 * Outside such a build it records nothing. An adapter it was told to wrap
 * runs all the same: `withRoutesLockfile` may have put this adapter in the
 * place of the one of the project, which must not go missing from a build.
 * @param environment - The environment variables of the build.
 * @param place - Where the adapter is loaded.
 * @returns The adapter.
 */
const loadAdapter = async (
  environment: Environment,
  place: Place,
): Promise<Adapter> => {
  const recording = recordingOf(environment, place);
  const specifier = settingOf(environment, INNER_ADAPTER_VARIABLE);
  const inner =
    specifier === undefined ? NO_ADAPTER : await loadInner(specifier, place);
  return wrap(inner, recording, place);
};

export { loadAdapter };
export type { Adapter, Place };
