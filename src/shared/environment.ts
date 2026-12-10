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

/** The adapter that was configured before next-routes-lockfile took its place. */
const INNER_ADAPTER_VARIABLE = "NEXT_ROUTES_LOCKFILE_INNER_ADAPTER";

/**
 * The app whose routes are recorded. One build command may build several apps,
 * and only this one may write the snapshot.
 */
const PROJECT_DIR_VARIABLE = "NEXT_ROUTES_LOCKFILE_DIR";

/** The file the adapter writes the routes of the build to. */
const SNAPSHOT_FILE_VARIABLE = "NEXT_ROUTES_LOCKFILE_SNAPSHOT";

/**
 * Absolute path of the adapter module that Next.js loads. It is an entry
 * point of the package, one folder above this one.
 */
const ADAPTER_PATH: string = path.join(import.meta.dirname, "..", "adapter.js");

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

/**
 * Names the file whose presence says that the app is a static export. Such a
 * build reports no route that a lockfile can hold, unlike an app whose last
 * route was removed, which has an empty set of routes to compare.
 * @param snapshotFile - The file the snapshot was meant for.
 * @returns The path of the file beside it.
 */
const staticExportFileOf = (snapshotFile: string): string =>
  `${snapshotFile}.export`;

/**
 * Names the file that holds the option by which the build built only part
 * of the app, such as `--debug-build-paths`. The routes of such a build are
 * not the routes of the app.
 * @param snapshotFile - The file the snapshot was meant for.
 * @returns The path of the file beside it.
 */
const partialBuildFileOf = (snapshotFile: string): string =>
  `${snapshotFile}.partial`;

/**
 * Names the file that says which build the snapshot comes from: the ID that
 * Next.js gave it and the folder it was built in. A later build of the app in
 * the same folder that was not recorded leaves another ID there, which the
 * command line can then tell.
 * @param snapshotFile - The file the snapshot was meant for.
 * @returns The path of the file beside it.
 */
const recordedBuildFileOf = (snapshotFile: string): string =>
  `${snapshotFile}.build`;

export {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  COMMENT_TOKEN_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  otherBuildsFileOf,
  partialBuildFileOf,
  recordedBuildFileOf,
  settingOf,
  staticExportFileOf,
};
export type { Environment };
