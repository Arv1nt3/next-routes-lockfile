import path from "node:path";

/** Environment variables, the way `process.env` holds them. */
type Environment = Readonly<Record<string, string | undefined>>;

/** Next.js loads the adapter at this path, unless next.config sets `adapterPath`. */
const ADAPTER_PATH_VARIABLE = "NEXT_ADAPTER_PATH";

/**
 * The token that writes the comment on a pull request. Only the command line
 * reads it: the build of the app is started without it.
 */
const COMMENT_TOKEN_VARIABLE = "NEXT_ROUTES_LOCKFILE_TOKEN";

/** Original adapter specifiers indexed by their recorder paths. */
const BINDINGS_VARIABLE = "NEXT_ROUTES_LOCKFILE_BINDINGS";

/** The adapter that was configured before next-routes-lockfile took its place. */
const INNER_ADAPTER_VARIABLE = "NEXT_ROUTES_LOCKFILE_INNER_ADAPTER";

/**
 * The app whose routes are recorded. One build command may build several apps,
 * and only this one may write the snapshot.
 */
const PROJECT_DIR_VARIABLE = "NEXT_ROUTES_LOCKFILE_DIR";

/** The file the adapter writes the routes of the build to. */
const SNAPSHOT_FILE_VARIABLE = "NEXT_ROUTES_LOCKFILE_SNAPSHOT";

const WINDOWS_KEYS = new Set([
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  "NEXT_ROUTES_LOCKFILE_ACTION",
  "NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR",
]);

/**
 * Windows treats differently cased names as aliases. Node sorts the keys
 * and keeps the first such name. Canonicalize reserved names before adding
 * the recorder's values and remove every spelling of its private token.
 * @param environment - The variables inherited by the CLI.
 * @param platform - The system running the child process.
 * @returns The environment to which recorder settings can be added.
 */
const buildEnvironment = (
  environment: Environment,
  platform: string,
): Environment => {
  const kept = new Map<string, string | undefined>();
  for (const key of Object.keys(environment).toSorted()) {
    const upper = key.toUpperCase();
    const name = platform === "win32" && WINDOWS_KEYS.has(upper) ? upper : key;
    if (upper !== COMMENT_TOKEN_VARIABLE && !kept.has(name)) {
      kept.set(name, environment[key]);
    }
  }
  return Object.fromEntries(kept);
};

/**
 * Absolute path of the adapter module that Next.js loads. It is an entry
 * point of the package, one folder above this one.
 */
const ADAPTER_PATH: string = path.join(import.meta.dirname, "..", "adapter.js");

/**
 * The unconfigured build has its own absolute module specifier. Its path
 * traverses a real directory that no configuration identity can contain.
 * @param root - The recorder entry in the CLI installation.
 * @returns The path reserved for the environment.
 */
const recorderPath = (root: string): string =>
  `${path.dirname(path.resolve(root))}${path.sep}adapter${path.sep}..${path.sep}adapter.js`;

/**
 * Reads a variable, taking an empty one for one that is not set. Next.js
 * reads `NEXT_ADAPTER_PATH` that way, and a tool that wraps the adapter of a
 * project has to agree with it on whether there is one.
 * @param environment - The environment variables.
 * @param variable - The name of the variable.
 * @returns Its value, or undefined when it is empty or not set.
 */
const settingOf = (
  environment: Environment,
  variable: string,
): string | undefined => {
  const value = environment[variable];
  return value === "" ? undefined : value;
};

/**
 * Names the file that explains why a snapshot could not be written.
 * @param snapshotFile - The file the snapshot was meant for.
 * @returns The path of the file beside it.
 */
const failureFileOf = (snapshotFile: string): string => `${snapshotFile}.error`;

/**
 * Names the file that lists the apps a build built besides the one it was
 * asked about, one folder on each line. With it, a run that got no routes can
 * say which app the build command built.
 * @param snapshotFile - The file the snapshot was meant for.
 * @returns The path of the file beside it.
 */
const otherBuildsFileOf = (snapshotFile: string): string =>
  `${snapshotFile}.others`;

export {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  COMMENT_TOKEN_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  buildEnvironment,
  failureFileOf,
  otherBuildsFileOf,
  recorderPath,
  settingOf,
};
export type { Environment };
