import {
  ADAPTER_PATH_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  settingOf,
} from "../shared/environment.js";
import { bindingsOf, selectedAdapter } from "./bindings.js";
import { setFields, withFields } from "../shared/objects.js";
import type { BuildContext } from "./read-build.js";
import { CHECK_AGAIN } from "../shared/check-command.js";
import type { Environment } from "../shared/environment.js";
import type { Paths } from "./visible-paths.js";
import type { Place } from "./load-inner.js";
import type { Recording } from "./record-routes.js";
import { adapterOf } from "./load-inner.js";
import { isRecord } from "../shared/guards.js";
import { recordRoutes } from "./record-routes.js";
import { showingPath } from "./visible-paths.js";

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

const modifyConfigOf = (
  inner: Inner,
  handOff: (target: string | undefined) => void,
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
    const modified = await showingPath(
      config,
      { original: inner.path, path: inner.path },
      async (shown) => {
        const result: unknown = await hook(shown, ...rest);
        if (isRecord(result)) {
          const target = result["adapterPath"];
          if (Boolean(target) && typeof target !== "string") {
            throw new TypeError(
              `modifyConfig returned a non-string adapterPath. The build cannot load that adapter. Return a module name or remove the field. ${CHECK_AGAIN}`,
            );
          }
          handOff(typeof target === "string" ? target : undefined);
        }
        return result;
      },
    );
    return isRecord(modified)
      ? setFields(modified, { adapterPath: own })
      : modified;
  };
};

const complete = async (
  paths: Paths,
  context: BuildContext,
  place: Place,
): Promise<object> => {
  // A finisher can read the fresh build during module initialization.
  const current = await adapterOf(paths.path, place, true);
  const hook = memberOf(current, "onBuildComplete");
  if (isHook(hook)) {
    await showingPath(context.config, paths, async (config) => {
      await hook({ ...context, config });
    });
  }
  return current;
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
  let current = inner.adapter;
  let { path } = inner;
  const own: Adapter = {
    name: ADAPTER_NAME,
    onBuildComplete: async (context: BuildContext): Promise<void> => {
      if (recording !== undefined) {
        await recordRoutes(context, recording);
      }
      current = await complete({ original: inner.path, path }, context, place);
    },
  };
  return new Proxy(own, {
    get: (target, name): unknown => {
      if (name === "onBuildComplete") {
        return target.onBuildComplete;
      }
      if (name === "modifyConfig") {
        return modifyConfigOf(inner, (targetPath) => {
          path = targetPath;
        });
      }
      const member = memberOf(current, name);
      return name === "name" ? (member ?? target.name) : member;
    },
  });
};

const forTarget = async (
  environment: Environment,
  place: Place,
  path: string | undefined,
): Promise<Adapter> => {
  const adapter = await adapterOf(path, place, false);
  return wrap({ adapter, path }, recordingOf(environment, place), place);
};

// Next.js tells us which wrapped config was exported only when it calls
// modifyConfig. Keep the two hooks paired by the config that it receives
// back, independently of other configs loaded in the same process.
const forSelection = (environment: Environment, place: Place): Adapter => {
  const completion = Symbol(ADAPTER_NAME);
  return {
    modifyConfig: async (
      config: object,
      ...rest: readonly unknown[]
    ): Promise<unknown> => {
      const path = selectedAdapter(
        environment,
        Reflect.get(config, "adapterPath"),
      );
      const adapter = await forTarget(environment, place, path);
      const hook = adapter["modifyConfig"];
      const result: unknown = isHook(hook)
        ? await hook(config, ...rest)
        : config;
      if (!isRecord(result)) {
        return result;
      }
      // Next.js 16.5 copies the returned config, including its accessors.
      // Keep the paired hook private across that copy without making it a
      // configuration option or including it in serialized build data.
      const bound = Object.isExtensible(result)
        ? result
        : withFields(result, {});
      return Object.defineProperty(bound, completion, {
        configurable: true,
        get: () => adapter.onBuildComplete,
      });
    },
    name: ADAPTER_NAME,
    onBuildComplete: async (context: BuildContext): Promise<void> => {
      const selected: unknown = Reflect.get(context.config, completion);
      if (!isHook(selected)) {
        throw new Error(
          `No matching configuration for this build. The recorder cannot select the original adapter. Wrap the final exported config with \`withRoutesLockfile\`. ${CHECK_AGAIN}`,
        );
      }
      await selected(context);
    },
  };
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
  // Next.js can reuse the loaded adapter for more than one project. The
  // first can be an ordinary app, before any wrappers have registered.
  if (
    settingOf(environment, ADAPTER_PATH_VARIABLE) !== undefined ||
    bindingsOf(environment).length > 0
  ) {
    return forSelection(environment, place);
  }
  const path = settingOf(environment, INNER_ADAPTER_VARIABLE);
  const adapter = await adapterOf(path, place, false);
  return wrap({ adapter, path }, recordingOf(environment, place), place);
};

export { loadAdapter };
export type { Adapter };
export type { Place } from "./load-inner.js";
