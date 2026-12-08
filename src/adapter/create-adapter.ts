import type { BuildContext, Recording } from "./record-routes.js";
import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import type { Environment } from "../shared/environment.js";
import { createRequire } from "node:module";
import { isRecord } from "../shared/guards.js";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { recordRoutes } from "./record-routes.js";

/**
 * A Next.js adapter that records the routes of a build. Every hook of an
 * adapter it wraps is kept as it is, apart from `onBuildComplete`.
 */
interface Adapter {
  readonly [hook: string]: unknown;
  readonly onBuildComplete: (context: BuildContext) => Promise<void>;
}

// The hooks of the adapter this one wraps. They belong to someone else, so
// nothing is assumed about them.
type InnerHooks = Readonly<Record<string, unknown>>;

type BuildCompleteHook = (context: BuildContext) => unknown;

// One run of the command line, which asks the adapter for the routes.
interface Session extends Recording {
  readonly innerAdapter: string | undefined;
}

const ADAPTER_NAME = "next-routes-lockfile";
const NO_HOOKS: InnerHooks = {};

const sessionOf = (environment: Environment): Session | undefined => {
  const projectDir = environment[PROJECT_DIR_VARIABLE];
  const snapshotFile = environment[SNAPSHOT_FILE_VARIABLE];
  return projectDir === undefined || snapshotFile === undefined
    ? undefined
    : {
        innerAdapter: environment[INNER_ADAPTER_VARIABLE],
        projectDir,
        snapshotFile,
      };
};

const isHook = (value: unknown): value is BuildCompleteHook =>
  typeof value === "function";

// Next.js takes the default export of an adapter module, or the module itself
// when it has none. The wrapped adapter must load the same way.
const unwrapDefault = (loaded: unknown): unknown =>
  isRecord(loaded) && loaded["default"] !== undefined
    ? loaded["default"]
    : loaded;

const toHooks = (value: unknown): InnerHooks =>
  isRecord(value) ? value : NO_HOOKS;

// A package name is looked up from the app, where the adapter is installed.
// A specifier that cannot be found fails the build, as it would without
// next-routes-lockfile in between.
const loadHooks = async (
  specifier: string,
  projectDir: string,
): Promise<InnerHooks> => {
  const fromProject = createRequire(path.join(projectDir, "package.json"));
  const location = pathToFileURL(fromProject.resolve(specifier)).href;
  const loaded: unknown = await import(location);
  return toHooks(unwrapDefault(loaded));
};

const wrap = (inner: InnerHooks, session: Session | undefined): Adapter => ({
  name: ADAPTER_NAME,
  ...inner,
  onBuildComplete: async (context: BuildContext): Promise<void> => {
    if (session !== undefined) {
      await recordRoutes(context, session);
    }
    if (isHook(inner["onBuildComplete"])) {
      await inner["onBuildComplete"](context);
    }
  },
});

/**
 * Creates the adapter that Next.js loads during a build started by the
 * command line. It records the routes of the build and hands every hook on to
 * the adapter that was configured before, if there was one.
 *
 * Outside such a build it does nothing.
 * @param environment - The environment variables of the build.
 * @returns The adapter.
 */
const loadAdapter = async (environment: Environment): Promise<Adapter> => {
  const session = sessionOf(environment);
  const inner =
    session?.innerAdapter === undefined
      ? NO_HOOKS
      : await loadHooks(session.innerAdapter, session.projectDir);
  return wrap(inner, session);
};

export { loadAdapter };
export type { Adapter };
