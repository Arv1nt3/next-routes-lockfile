import { appsIn, foldersWithLockfiles } from "./discovery.ts";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

describe("fixture discovery", () => {
  it.each(["\r", "\n", "\u2028", "\u2029"])(
    "finds a config-free app with %j in a name, even without a lockfile",
    (separator) => {
      expect.hasAssertions();

      const files = [
        `pages-only/pages/post${separator}title.jsx`,
        `groups/src/app/(a${separator}b)/layout.tsx`,
        `groups/src/app/(a${separator}b)/page.tsx`,
      ];

      expect(appsIn(files)).toStrictEqual(["groups", "pages-only"]);
      expect(foldersWithLockfiles(files)).toStrictEqual([]);
    },
  );

  it("still discovers projects and routes named public", () => {
    expect.hasAssertions();

    const files = [
      "single/pages/public/about.tsx",
      "pages-only/src/app/public/page.tsx",
      "multi/apps/public/next.config.mjs",
      "multi/apps/public/pages/index.jsx",
      "multi/apps/public/next-routes.lock",
    ];

    expect(appsIn(files)).toStrictEqual([
      "multi/apps/public",
      "pages-only",
      "single",
    ]);
    expect(foldersWithLockfiles(files)).toStrictEqual(["multi/apps/public"]);
  });

  it("distinguishes extra baselines from public assets and documents", () => {
    expect.hasAssertions();

    const files = [
      "app-router/next.config.mjs",
      "app-router/next-routes.lock",
      "app-router/public/next-routes.lock",
      "app-router/public/examples/next-routes.lock",
      "app-router/public/pages/code.jsx",
      "app-router/app/next-routes.lock/page.jsx",
      "extra/next-routes.lock",
      "handbook/pages/README.md",
      "handbook/app/logo.png",
      "monorepo/apps/web/src/pages/index.tsx",
    ];

    expect(appsIn(files)).toStrictEqual(["app-router", "monorepo/apps/web"]);
    expect(foldersWithLockfiles(files)).toStrictEqual(["app-router", "extra"]);
  });
});
