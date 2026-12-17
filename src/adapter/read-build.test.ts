import type { BuildContext, ObservedBuild } from "./read-build.js";
import { describe, expect, it, vi } from "vitest";
import type { BuildOutputs } from "../core/build-result.js";
import { buildFingerprint } from "../shared/build-identity.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readBuild } from "./read-build.js";

vi.setConfig({ testTimeout: 5000 });

const NULL_VALUE: unknown = JSON.parse("null");
const ONE_HOUR = 3600;
const NO_OUTPUTS: BuildOutputs = {
  appPages: [],
  appRoutes: [],
  pages: [],
  pagesApi: [],
  prerenders: [],
  staticFiles: [],
};

const writeJson = async (
  value: unknown,
  ...segments: readonly string[]
): Promise<void> => {
  const file = path.join(...segments);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
};

// A build directory with everything that is read from it.
const writeBuildDirectory = async (): Promise<string> => {
  const distDir = await makeTempDir();
  await Promise.all([
    fs.writeFile(path.join(distDir, "account.html"), ""),
    writeJson(
      { functions: { "/shop": { name: "pages/shop/index" } } },
      distDir,
      "server",
      "middleware-manifest.json",
    ),
    writeJson(
      { "/page": "/", "/sitemap.xml/route": "/sitemap.xml" },
      distDir,
      "app-path-routes-manifest.json",
    ),
    writeJson(
      {
        routes: {
          "/about": {
            dataRoute: "/about.rsc",
            initialRevalidateSeconds: false,
            srcRoute: "/about",
          },
          "/feed.xml": {
            dataRoute: NULL_VALUE,
            initialRevalidateSeconds: ONE_HOUR,
            srcRoute: NULL_VALUE,
          },
        },
      },
      distDir,
      "prerender-manifest.json",
    ),
  ]);
  return distDir;
};

// Outputs with one prerender, whose shell is the empty file of that directory.
const outputsOf = (distDir: string): BuildOutputs => ({
  ...NO_OUTPUTS,
  prerenders: [
    {
      fallback: {
        filePath: path.join(distDir, "account.html"),
        postponedState: "state",
      },
      id: "/account",
      parentOutputId: "/account",
    },
  ],
});

describe(readBuild, () => {
  it("gathers the outputs and what the build directory adds to them", async () => {
    expect.hasAssertions();

    const distDir = await writeBuildDirectory();
    const outputs = outputsOf(distDir);
    const context: BuildContext = {
      buildId: "build-1",
      config: { basePath: "/docs", i18n: { locales: ["en", "fr"] } },
      distDir,
      outputs,
      projectDir: path.dirname(distDir),
    };

    await expect(readBuild(context)).resolves.toStrictEqual<ObservedBuild>({
      appRouterRoutes: ["/", "/sitemap.xml"],
      basePath: "/docs",
      dataRoutes: ["/about.rsc"],
      distDir,
      edgeRoutes: { "pages/shop/index": "/shop" },
      emptyShells: ["/account"],
      fingerprint: await buildFingerprint(distDir, [
        { empty: true, file: path.join(distDir, "account.html") },
      ]),
      handlerRoutes: ["/sitemap.xml"],
      locales: ["en", "fr"],
      outputs,
      pathOwners: { "/about": "/about" },
      renderedPaths: ["/about", "/feed.xml"],
      revalidateTimes: { "/feed.xml": ONE_HOUR },
      shells: [
        {
          empty: true,
          file: path.join(distDir, "account.html"),
          id: "/account",
        },
      ],
    });
  });
});

describe("readBuild of a plain build", () => {
  it("reads a build without a base path, locales or manifests", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();
    const context: BuildContext = {
      buildId: "build-1",
      config: {},
      distDir,
      outputs: NO_OUTPUTS,
      projectDir: path.dirname(distDir),
    };

    await expect(readBuild(context)).resolves.toStrictEqual<ObservedBuild>({
      appRouterRoutes: [],
      basePath: "",
      dataRoutes: [],
      distDir,
      edgeRoutes: {},
      emptyShells: [],
      fingerprint: undefined,
      handlerRoutes: [],
      locales: [],
      outputs: NO_OUTPUTS,
      pathOwners: {},
      renderedPaths: [],
      revalidateTimes: {},
      shells: [],
    });
  });
});
