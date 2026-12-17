import path from "node:path";

const LOCKFILE = "next-routes.lock";

// A file that makes the folders above it a Next.js app: its config, in any
// form that Next.js reads (`.js`, `.mjs`, `.ts`, `.mts`), or a route source under
// `app` or `pages`, also below `src`. The app is the first such folder on the
// path. A folder with neither, such as the TypeScript project of the
// fixtures, is no app.
const APP_FILE =
  /^(?<app>.+?)\/(?:next\.config\.m?[jt]s|(?:src\/)?(?:app|pages)\/.+\.[jt]sx?)$/su;

const appOf = (file: string): string[] => {
  const app = APP_FILE.exec(file)?.groups?.["app"];
  return app === undefined ? [] : [app];
};

// Public is an asset folder only at the root of an app. It can also
// be a route segment or the name of a project in a monorepo.
const sourcesOf = (files: readonly string[]): string[] => {
  const roots = new Set(files.flatMap((file) => appOf(file)));
  const assets = [...roots].map((root) => `${root}/public/`);
  return files.filter(
    (file) => !assets.some((prefix) => file.startsWith(prefix)),
  );
};

// Every folder that holds a lockfile, but not a folder of an app that is
// named like one.
const foldersWithLockfiles = (files: readonly string[]): string[] =>
  sourcesOf(files)
    .filter((file) => path.posix.basename(file) === LOCKFILE)
    .map((file) => path.posix.dirname(file))
    .toSorted();

// Every fixture app, found by its own files, whether it has a lockfile or not.
const appsIn = (files: readonly string[]): string[] =>
  [...new Set(sourcesOf(files).flatMap((file) => appOf(file)))].toSorted();

export { appsIn, foldersWithLockfiles };
