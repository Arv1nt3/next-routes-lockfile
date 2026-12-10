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
import { setFields } from "../shared/objects.js";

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

/** The adapter that the project set, which this one wraps. */
interface Inner {
  readonly adapter: object;
  /**
   * The path that the project gave for it, which Next.js would show in the
   * `adapterPath` of the config: an adapter may look for files beside it.
   * A project without an adapter gave none.
   */
  readonly path: string | undefined;
}

type Hook = (...parameters: readonly unknown[]) => unknown;

const ADAPTER_NAME = "next-routes-lockfile";
// Stands in for the wrapped adapter when there is none.
const NO_ADAPTER: object = {};
// The module of Next.js that imports an adapter when it reads the config.
const NEXT_CONFIG_MODULE = ["next", "dist", "server", "config.js"];
// The module of the same Next.js that imports the adapter that the config
// names once the build is complete, as a path from the one above.
const BUILD_COMPLETE_MODULE = [
  "..",
  "..",
  "build",
  "adapter",
  "build-complete.js",
];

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

// An adapter that a hook of the config names takes over only once the build
// is complete, and Next.js looks it up then, from another of its modules: a
// relative path counts from there.
const completionBaseOf = (place: Place): string => {
  const base = lookupBaseOf(place);
  return isNextConfigModule(base)
    ? path.join(base, ...BUILD_COMPLETE_MODULE)
    : base;
};

// A specifier that cannot be found fails the build, as it would without
// next-routes-lockfile in between.
//
// This adapter is never the one it wraps. A module that imports itself while
// it loads waits for itself, and Node.js then ends the build without an error
// and without having built anything.
const loadInner = async (
  specifier: string,
  base: string,
  self: string,
): Promise<object> => {
  const file = createRequire(base).resolve(specifier);
  if (isSameFile(file, self)) {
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

// The wrapped adapter sees the config as it would without
// next-routes-lockfile in between, with its own path in `adapterPath`. The
// path is set on the config itself, so that a config built from a class keeps
// what only it holds, and set back once the hook has returned.
//
// It may hand the end of the build to another adapter: its `modifyConfig`
// returns a config whose `adapterPath` names that adapter, and Next.js loads
// that one when the build is complete. The config keeps naming this adapter,
// so that the routes are still recorded, and the adapter it named ends the
// build. A config that names no adapter leaves none to end it.
const modifyConfigOf = (
  inner: Inner,
  place: Place,
  handOff: (finisher: Inner) => void,
): unknown => {
  const hook = memberOf(inner.adapter, "modifyConfig");
  if (!isHook(hook)) {
    return hook;
  }
  return async (
    config: object,
    ...rest: readonly unknown[]
  ): Promise<unknown> => {
    const own: unknown = Reflect.get(config, "adapterPath");
    const shown = setFields(config, { adapterPath: inner.path });
    const modified: unknown = await hook(shown, ...rest);
    if (!isRecord(modified)) {
      return modified;
    }
    const named = modified["adapterPath"];
    setFields(config, { adapterPath: own });
    // An adapter that keeps its own path is loaded again as the same module,
    // which Node.js imports only once.
    handOff(
      typeof named === "string"
        ? {
            adapter: await loadInner(
              named,
              completionBaseOf(place),
              place.self,
            ),
            path: named,
          }
        : { adapter: NO_ADAPTER, path: undefined },
    );
    return setFields(modified, { adapterPath: own });
  };
};

// The adapter that ends the build sees the config as Next.js would hand it
// to that adapter, with its own path in `adapterPath`: an adapter may look
// for files beside it. As for `modifyConfig`, the path is set on the config
// itself and set back once the hook has returned.
const complete = async (
  finisher: Inner,
  context: BuildContext,
): Promise<void> => {
  const hook = memberOf(finisher.adapter, "onBuildComplete");
  if (!isHook(hook)) {
    return;
  }
  const { config } = context;
  const own = config.adapterPath;
  const shown = setFields(config, { adapterPath: finisher.path });
  await hook({ ...context, config: shown });
  setFields(config, { adapterPath: own });
};

// The wrapped adapter is consulted on every read, not copied: a copy would
// miss what it inherits and what it sets later. The proxy stands on an object
// of its own, because a proxy of the adapter itself could not answer
// `onBuildComplete` differently when the adapter is frozen.
const wrap = (
  inner: Inner,
  recording: Recording | undefined,
  place: Place,
): Adapter => {
  // The adapter whose hooks end the build.
  let finisher = inner;
  const handOff = (next: Inner): void => {
    finisher = next;
  };
  const own: Adapter = {
    name: ADAPTER_NAME,
    onBuildComplete: async (context: BuildContext): Promise<void> => {
      if (recording !== undefined) {
        await recordRoutes(context, recording);
      }
      await complete(finisher, context);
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
      const member = memberOf(finisher.adapter, name);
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
  const adapter =
    specifier === undefined
      ? NO_ADAPTER
      : await loadInner(specifier, lookupBaseOf(place), place.self);
  return wrap({ adapter, path: specifier }, recording, place);
};

export { loadAdapter };
export type { Adapter, Place };
