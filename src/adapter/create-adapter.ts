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

/**
 * A Next.js adapter that records the routes of a build. Everything else it is
 * asked for comes from the adapter it wraps.
 */
interface Adapter {
  readonly [member: string]: unknown;
  readonly onBuildComplete: (context: BuildContext) => Promise<void>;
}

type Hook = (...parameters: readonly unknown[]) => unknown;

// One run of the command line, which asks the adapter for the routes.
interface Session extends Recording {
  readonly innerAdapter: string | undefined;
}

const ADAPTER_NAME = "next-routes-lockfile";
// Stands in for the wrapped adapter when there is none.
const NO_ADAPTER: object = {};

const sessionOf = (environment: Environment): Session | undefined => {
  const projectDir = settingOf(environment, PROJECT_DIR_VARIABLE);
  const snapshotFile = settingOf(environment, SNAPSHOT_FILE_VARIABLE);
  return projectDir === undefined || snapshotFile === undefined
    ? undefined
    : {
        innerAdapter: settingOf(environment, INNER_ADAPTER_VARIABLE),
        projectDir,
        snapshotFile,
      };
};

const isHook = (value: unknown): value is Hook => typeof value === "function";

// Next.js takes the default export of an adapter module, or the module itself
// when it has none. The wrapped adapter must load the same way.
const unwrapDefault = (loaded: unknown): unknown =>
  isRecord(loaded) && loaded["default"] !== undefined
    ? loaded["default"]
    : loaded;

// A package name is looked up from the app, where the adapter is installed.
// A specifier that cannot be found fails the build, as it would without
// next-routes-lockfile in between.
const loadInner = async (
  specifier: string,
  projectDir: string,
): Promise<object> => {
  const fromProject = createRequire(path.join(projectDir, "package.json"));
  const location = pathToFileURL(fromProject.resolve(specifier)).href;
  const adapter = unwrapDefault(await import(location));
  return isRecord(adapter) ? adapter : NO_ADAPTER;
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

// The wrapped adapter is consulted on every read, not copied: a copy would
// miss what it inherits and what it sets later. The proxy stands on an object
// of its own, because a proxy of the adapter itself could not answer
// `onBuildComplete` differently when the adapter is frozen.
const wrap = (inner: object, session: Session | undefined): Adapter => {
  const own: Adapter = {
    name: ADAPTER_NAME,
    onBuildComplete: async (context: BuildContext): Promise<void> => {
      if (session !== undefined) {
        await recordRoutes(context, session);
      }
      const hook = memberOf(inner, "onBuildComplete");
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
      const member = memberOf(inner, name);
      return name === "name" ? (member ?? target["name"]) : member;
    },
  });
};

/**
 * Creates the adapter that Next.js loads during a build started by the
 * command line. It records the routes of the build and hands everything else
 * on to the adapter that was configured before, if there was one.
 *
 * Outside such a build it does nothing.
 * @param environment - The environment variables of the build.
 * @returns The adapter.
 */
const loadAdapter = async (environment: Environment): Promise<Adapter> => {
  const session = sessionOf(environment);
  const inner =
    session?.innerAdapter === undefined
      ? NO_ADAPTER
      : await loadInner(session.innerAdapter, session.projectDir);
  return wrap(inner, session);
};

export { loadAdapter };
export type { Adapter };
