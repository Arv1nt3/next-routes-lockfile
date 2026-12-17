import type { BuildOutputs, BuildResult } from "../core/build-result.js";
import { fingerprintOf, readManifests } from "../shared/build-identity.js";
import { readAppRoutes, readEdgeRoutes } from "./build-manifests.js";
import type { ShellState } from "./shells.js";
import { readPrerendered } from "./prerender-manifest.js";
import { readShells } from "./shells.js";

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

interface ObservedBuild extends BuildResult {
  readonly fingerprint: string | undefined;
  readonly shells: readonly ShellState[];
}

/**
 * Gathers what classification needs to know about a build: the outputs that
 * Next.js hands to an adapter, and from the build directory the few things
 * those outputs leave out or name differently from version to version.
 * @param context - What Next.js reports about the build.
 * @returns The build, ready to be classified.
 */
const readBuild = async (context: BuildContext): Promise<ObservedBuild> => {
  const { config, distDir, outputs } = context;
  const [manifests, shells] = await Promise.all([
    readManifests(distDir),
    readShells(outputs.prerenders),
  ]);
  const prerendered = readPrerendered(manifests);
  // A build without a prerender manifest has no fingerprint and cannot be
  // verified. In a complete build, every App function needs declarations.
  const hasApp = outputs.appPages.length > 0 || outputs.appRoutes.length > 0;
  const appRoutes = readAppRoutes(
    manifests,
    manifests.prerender !== undefined && hasApp,
  );
  return {
    appRouterRoutes: appRoutes.routes,
    basePath: config.basePath ?? "",
    dataRoutes: prerendered.dataRoutes,
    distDir,
    edgeRoutes: readEdgeRoutes(manifests, [
      ...outputs.pages,
      ...outputs.pagesApi,
    ]),
    emptyShells: shells.filter(({ empty }) => empty).map(({ id }) => id),
    fingerprint: fingerprintOf(manifests, shells),
    handlerRoutes: appRoutes.handlers,
    locales: config.i18n?.locales ?? [],
    outputs,
    pathOwners: prerendered.owners,
    renderedPaths: prerendered.paths,
    revalidateTimes: prerendered.revalidateTimes,
    shells,
  };
};

export { readBuild };
export type { BuildContext, ObservedBuild };
