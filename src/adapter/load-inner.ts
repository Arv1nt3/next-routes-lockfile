import { CHECK_AGAIN } from "../shared/check-command.js";
import { createRequire } from "node:module";
import { isRecord } from "../shared/guards.js";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readUtf8IfPresent } from "../shared/files.js";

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
  /** The actual CommonJS entry point, including through a bin symlink. */
  readonly main?: string | undefined;
  /** The absolute path of the module of this adapter. */
  readonly self: string;
}

// Stands in for the wrapped adapter when there is none.
const NO_ADAPTER: object = {};
// The module of Next.js that imports an adapter when it reads the config.
const NEXT_CONFIG_MODULE = ["dist", "server", "config.js"];
// The module of the same Next.js that imports the adapter that the config
// names once the build is complete, as a path from the one above.
const BUILD_COMPLETE_MODULE = [
  "..",
  "..",
  "build",
  "adapter",
  "build-complete.js",
];

// An adapter is an object with hooks. A function can carry hooks as well: a
// class with static methods is one.
const isAdapter = (value: unknown): value is object =>
  isRecord(value) || typeof value === "function";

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

// Package-manager aliases and symlink targets need not end in "next".
// Check the package that owns a matching module, including a workspace
// whose published name differs from the name of its directory.
const ownerOf = async (file: string): Promise<readonly string[]> => {
  const root = path.join(file, "..", "..", "..");
  const encoded = await readUtf8IfPresent(path.join(root, "package.json"));
  const manifest: unknown =
    encoded === undefined ? { name: path.basename(root) } : JSON.parse(encoded);
  return isRecord(manifest) && manifest["name"] === "next" ? [file] : [];
};

const configsOf = async (
  loaded: readonly string[],
): Promise<readonly string[]> => {
  const reads: Promise<readonly string[]>[] = [];
  for (const file of loaded) {
    if (isNextConfigModule(file)) {
      reads.push(ownerOf(file));
    }
  }
  const owners = await Promise.all(reads);
  return owners.flat();
};

// A preload can load another Next.js first. With several copies in memory,
// the command or worker running this phase identifies its owner.
const BIN = 1;
const LAUNCHERS = [
  "bin/next",
  "compiled/jest-worker/processChild.js",
  "compiled/jest-worker/threadChild.js",
  "lib/worker/worker-process-child.js",
  "lib/worker/worker-thread-child.js",
];
const lookupBaseOf = async ({
  argv,
  cwd,
  loaded,
  main,
}: Place): Promise<string> => {
  const configs = await configsOf(loaded);
  const [single, more] = configs;
  if (single === undefined) {
    return path.join(cwd, "package.json");
  }
  if (more === undefined) {
    return single;
  }
  const current = configs.find((file) =>
    LAUNCHERS.some(
      (launch) =>
        path.join(path.dirname(file), "..", launch) === (main ?? argv[BIN]),
    ),
  );
  if (current === undefined) {
    throw new Error(
      `Cannot choose an adapter because multiple Next.js installations are loaded. Remove the preload or run the build with a single Next.js installation. ${CHECK_AGAIN}`,
    );
  }
  return current;
};

// An adapter that a hook of the config names takes over only once the build
// is complete, and Next.js looks it up then, from another of its modules: a
// relative path counts from there.
const completionBaseOf = (base: string): string =>
  isNextConfigModule(base) ? path.join(base, ...BUILD_COMPLETE_MODULE) : base;

// A specifier that cannot be found fails the build, as it would without
// next-routes-lockfile in between.
//
// This adapter is never the one it wraps. A module that imports itself while
// it loads waits for itself, and Node.js then ends the build without an error
// and without having built anything.
/**
 * Resolves the selected adapter from the Next.js module for this phase.
 * @param specifier - The project's adapter path, when present.
 * @param place - The process loading it.
 * @param completing - Whether the build is now complete.
 * @returns The project adapter, or an object without hooks.
 */
const adapterOf = async (
  specifier: string | undefined,
  place: Place,
  completing: boolean,
): Promise<object> => {
  if (specifier === undefined || specifier === "") {
    return NO_ADAPTER;
  }
  const initial = await lookupBaseOf(place);
  const base = completing ? completionBaseOf(initial) : initial;
  const file = createRequire(base).resolve(specifier);
  if (isSameFile(file, place.self)) {
    return NO_ADAPTER;
  }
  const adapter = unwrapDefault(await import(pathToFileURL(file).href));
  return isAdapter(adapter) ? adapter : NO_ADAPTER;
};

export { adapterOf };
export type { Place };
