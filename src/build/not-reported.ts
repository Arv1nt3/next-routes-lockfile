import { codeSpan, quoteBlock, visibly } from "../report/quoting.js";
import { readTextIfPresent, toPosix } from "../shared/files.js";
import type { Attempt } from "./attempt.js";
import { failed } from "./attempt.js";
import { otherBuildsFileOf } from "../shared/environment.js";
import path from "node:path";

/** What a run asked a build for. */
interface Asked {
  /** Where the build command ran, which is where the person is. */
  readonly cwd: string;
  /** Absolute path of the app whose routes the run wants. */
  readonly projectDir: string;
}

const HEADLINE = "The build finished without reporting its routes.";

const USUAL_CAUSES = `The usual causes:
  - next.config sets \`adapterPath\`. Wrap the config with \`withRoutesLockfile\` from
    "next-routes-lockfile", which keeps your adapter working.
  - The build command did not run \`next build\`, or a build cache (Turborepo, Nx)
    replayed an earlier build. Build the app without the cache. With Turborepo,
    add \`"env": ["NEXT_ADAPTER_PATH", "NEXT_ROUTES_LOCKFILE_*"]\` to the build
    task, so that this build is never taken from the cache of another one.
  - The build does not get the environment variables of this command, or it
    runs on another machine or in a container. Let NEXT_ADAPTER_PATH and
    NEXT_ROUTES_LOCKFILE_* through, and run this command where the build runs.
  - The build command runs next-routes-lockfile itself. Give this command the
    build that one runs, such as \`next build\`.`;

const UP = "..";
const HERE = ".";
const LINE_BREAK = "\n";

// A folder the way the person would type it: from where they are when it
// lies there, in full when it lies elsewhere.
const nameOf = (folder: string, cwd: string): string => {
  const relative = path.relative(cwd, folder);
  if (relative === "") {
    return HERE;
  }
  const [first] = relative.split(path.sep);
  return first === UP || path.isAbsolute(relative) ? folder : toPosix(relative);
};

// A report may end up in Markdown, where a folder named with a backtick
// would otherwise end the code span and turn the rest of the name into text.
const placeOf = (name: string): string =>
  name === HERE ? "the current folder" : codeSpan(name);

const jsonIn = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    // A line that holds no JSON, such as the empty one at the end.
  }
  return undefined;
};

// The adapter writes each folder on a line of its own as a JSON string, since
// a folder may have a line break in its name. It writes the absolute path
// that Next.js gives it, so any other string comes from a damaged note: an
// empty one would name the current folder.
const folderIn = (line: string): string | undefined => {
  const folder = jsonIn(line);
  return typeof folder === "string" && path.isAbsolute(folder)
    ? folder
    : undefined;
};

// A build command may build one app twice, and then lists it twice.
const foldersOf = (notes: string): readonly string[] => [
  ...new Set(
    notes
      .split(LINE_BREAK)
      .map((line) => folderIn(line))
      .filter((folder) => folder !== undefined),
  ),
];

// The build command built Next.js apps, and none of them is the one that was
// asked about. Naming them is all the person needs: the usual mistake is a
// command run at the root of a monorepo without `--dir`.
const builtOthers = (folders: readonly string[], asked: Asked): string => {
  const place = placeOf(nameOf(asked.projectDir, asked.cwd));
  const names = folders.map((folder) => visibly(nameOf(folder, asked.cwd)));
  return `This command looked for the app in ${place}, and the build command built:

${quoteBlock(names.join(LINE_BREAK))}

To record the routes of an app in that list, give its folder with \`--dir\`. To record the app in ${place}, give a build command that builds it.`;
};

/**
 * Explains a build that succeeded and left no routes behind.
 * @param snapshotFile - The file the routes were meant for.
 * @param asked - Which app the run asked about, and from where.
 * @returns The failure: which apps the build built when it built others,
 *   else what usually keeps a build from reporting. A note that names no
 *   folder, as a damaged one may, gives the usual causes too.
 */
const notReported = async (
  snapshotFile: string,
  asked: Asked,
): Promise<Attempt<never>> => {
  const notes = await readTextIfPresent(otherBuildsFileOf(snapshotFile));
  const folders = notes === undefined ? [] : foldersOf(notes);
  return failed(
    HEADLINE,
    folders.length === 0 ? USUAL_CAUSES : builtOthers(folders, asked),
  );
};

export { notReported };
export type { Asked };
