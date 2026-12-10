import type { BuildOutputs, BuildResult } from "../core/build-result.js";
import { readAppRoutes, readEdgeRoutes } from "./build-manifests.js";
import { findEmptyShells } from "./shells.js";
import { readPrerendered } from "./prerender-manifest.js";

/**
 * What Next.js hands to `onBuildComplete`, as far as next-routes-lockfile
 * needs it.
 */
interface BuildContext {
  /**
   * The ID that Next.js gave this build, which it also writes to the file
   * `BUILD_ID` of the build directory.
   */
  readonly buildId: string;
  readonly config: {
    /**
     * The adapter that Next.js loaded for the build. The adapter that ends the
     * build is shown its own path here, as it would be without
     * next-routes-lockfile in between.
     */
    readonly adapterPath?: string | undefined;
    readonly basePath?: string | undefined;
    readonly i18n?: { readonly locales: readonly string[] } | null | undefined;
    readonly output?: string | undefined;
  };
  /** Absolute path of the build directory. */
  readonly distDir: string;
  readonly outputs: BuildOutputs;
  /** Absolute path of the app that was built. */
  readonly projectDir: string;
}

/**
 * Gathers what classification needs to know about a build: the outputs that
 * Next.js hands to an adapter, and from the build directory the few things
 * those outputs leave out or name differently from version to version.
 * @param context - What Next.js reports about the build.
 * @returns The build, ready to be classified.
 */
const readBuild = async (context: BuildContext): Promise<BuildResult> => {
  const { config, distDir, outputs } = context;
  const [appRoutes, edgeRoutes, emptyShells, prerendered] = await Promise.all([
    readAppRoutes(distDir),
    readEdgeRoutes(distDir),
    findEmptyShells(outputs.prerenders),
    readPrerendered(distDir),
  ]);
  return {
    appRouterRoutes: appRoutes.routes,
    basePath: config.basePath ?? "",
    dataRoutes: prerendered.dataRoutes,
    distDir,
    edgeRoutes,
    emptyShells,
    handlerRoutes: appRoutes.handlers,
    locales: config.i18n?.locales ?? [],
    outputs,
    pathOwners: prerendered.owners,
    renderedPaths: prerendered.paths,
    revalidateTimes: prerendered.revalidateTimes,
  };
};

export { readBuild };
export type { BuildContext };
