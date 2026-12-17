import {
  APP,
  EDGE,
  ROUTES,
  SERVER,
  record,
} from "./build-manifests.fixtures.js";
import { assert, describe, expect, it, vi } from "vitest";
import {
  edgeFunctionOf,
  functionsOf,
  handlersOf,
  pagesOf,
} from "../core/classify.fixtures.js";
import type { Build } from "./build-manifests.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const BAD_JSON = "The file is not valid JSON.";
const BAD_MAP = "Expected an object.";
const BAD_APP = "Expected a route for every page and route handler.";
const NO_APP = "The build uses the App Router but lists no App routes.";
const DIFFERENT =
  "Its App entries disagree with app-path-routes-manifest.json.";
const BAD_EDGE =
  "Expected a functions mapping with a valid route and entry name for each edge function.";
const NOTHING: unknown = JSON.parse("null");
const HOME = { "/page": "/" };
const NAME = "/tags/[slug]/sitemap.xml";
const FILE = "/tags/[slug]/sitemap.xml/route";
const VALID = JSON.stringify({ ...HOME, [FILE]: NAME });
const SOURCES = JSON.stringify({
  "/page": "app/page.js",
  "/tags/[slug]/sitemap.xml/route": "app/tags/[slug]/sitemap.xml/route.js",
});
const PAGES = JSON.stringify({ appType: "pages" });
const APP_ONLY = JSON.stringify({ appType: "app" });
const MIXED = JSON.stringify({ appType: "hybrid" });
const EDGE_PAGE = edgeFunctionOf("pages/shop/index", "/shop/index");
const FOR_PAGE = { pages: [EDGE_PAGE] };
const HEADER = "# next-routes-lockfile format 1\n";

const refuse = async (
  build: Build,
  file: string,
  reason: string,
): Promise<void> => {
  const result = await record(build);
  assert.ok(!result.ok);

  expect(result.failure.evidence).toContain(
    `Cannot use ${file}. ${reason} The route list cannot be verified. Check that no build step changes the manifests. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run \`./node_modules/.bin/next-routes-lockfile check\`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run \`yarn next-routes-lockfile check\` if no script has that name.`,
  );
};

describe("recording a handler listed only by the App Router manifest", () => {
  it.each([APP_ONLY, MIXED])("keeps the handler for %s", async (routes) => {
    expect.hasAssertions();

    const outputs = { appPages: functionsOf("/") };

    await expect(
      record({ app: VALID, outputs, routes, sources: SOURCES }),
    ).resolves.toStrictEqual({
      ok: true,
      value: `${HEADER}/ dynamic\n${NAME} dynamic\n`,
    });
  });

  it.each(["tags/[slug]/sitemap.xml", NOTHING])(
    "refuses a damaged handler value %j beside a valid page",
    async (value) => {
      expect.hasAssertions();

      const app = JSON.stringify({ ...HOME, [FILE]: value });

      await refuse({ app, routes: APP_ONLY, sources: SOURCES }, APP, BAD_APP);
    },
  );

  it("refuses a file with an invalid name", async () => {
    expect.hasAssertions();

    await refuse({ app: '{"other":"/other"}' }, APP, BAD_APP);
  });

  it.each([
    [APP, "app"],
    [SERVER, "sources"],
    [ROUTES, "routes"],
    [EDGE, "middleware"],
  ] as const)("names the damaged file %s", async (name, key) => {
    expect.hasAssertions();

    await refuse({ [key]: "{broken" }, name, BAD_JSON);
    await refuse({ [key]: "[]" }, name, BAD_MAP);
  });
});

describe("recording a build with missing App declarations", () => {
  it.each([APP_ONLY, MIXED])(
    "requires declarations when Next.js reports %s",
    async (routes) => {
      expect.hasAssertions();

      await refuse({ routes }, APP, NO_APP);
      await refuse({ app: "{}", routes }, APP, NO_APP);
    },
  );

  it("requires declarations for an App page even without a routing manifest", async () => {
    expect.hasAssertions();

    await refuse({ outputs: { appPages: functionsOf("/") } }, APP, NO_APP);
  });

  it("requires declarations for a route handler even without a page", async () => {
    expect.hasAssertions();

    await refuse({ outputs: { appRoutes: handlersOf("/other") } }, APP, NO_APP);
  });

  it("rejects an invalid app type", async () => {
    expect.hasAssertions();

    await refuse(
      { routes: '{"appType":"other"}' },
      ROUTES,
      "Expected appType to be app, hybrid or pages.",
    );
  });

  it("rejects App declarations in a Pages-only build", async () => {
    expect.hasAssertions();

    await refuse(
      { app: VALID, routes: PAGES },
      APP,
      "A Pages-only build cannot declare App routes.",
    );
  });
});

describe("checking the source files of App declarations", () => {
  it("refuses an omitted handler when the remaining page still looks valid", async () => {
    expect.hasAssertions();

    await refuse(
      { app: JSON.stringify(HOME), sources: SOURCES },
      SERVER,
      DIFFERENT,
    );
    await refuse({ sources: SOURCES }, SERVER, DIFFERENT);
  });

  it.each([
    "{}",
    '{"/other/page":"app/other/page.js"}',
    '{"/page":true}',
    '{"/page":""}',
  ])("rejects a conflicting source map %s", async (sources) => {
    expect.hasAssertions();

    await refuse({ app: JSON.stringify(HOME), sources }, SERVER, DIFFERENT);
  });

  it.each([{}, { sources: "{}" }, { app: "{}", sources: "{}" }] as const)(
    "allows an empty or absent App index in a Pages build %j",
    async (files) => {
      expect.hasAssertions();

      const outputs = { pages: pagesOf("/news") };

      await expect(
        record({ ...files, outputs, routes: PAGES }),
      ).resolves.toStrictEqual({
        ok: true,
        value: `${HEADER}/news dynamic\n`,
      });
    },
  );
});

describe("verifying the middleware manifest", () => {
  it("uses the edge route supplied for a Pages index file", async () => {
    expect.hasAssertions();

    const middleware = JSON.stringify({
      functions: {
        "/api/route": { name: "app/api/route" },
        "/other": { name: "app/\u{2028}page" },
        "/shop": { name: "pages/shop/index", page: "/shop/index" },
      },
    });

    await expect(
      record({ middleware, outputs: FOR_PAGE }),
    ).resolves.toStrictEqual({
      ok: true,
      value: `${HEADER}/shop dynamic\n`,
    });
  });

  it.each(["{}", '{"functions":[]}', '{"functions":null}'])(
    "requires a valid functions object when the file is present %s",
    async (middleware) => {
      expect.hasAssertions();

      await refuse({ middleware }, EDGE, BAD_EDGE);
    },
  );

  it.each([{}, { middleware: '{"functions":{}}' }] as const)(
    "requires the edge entry for a Pages function %j",
    async (files) => {
      expect.hasAssertions();

      await refuse({ ...files, outputs: FOR_PAGE }, EDGE, BAD_EDGE);
      await refuse(
        {
          ...files,
          outputs: {
            pagesApi: [edgeFunctionOf("pages/api/v1/index", "/api/v1/index")],
          },
        },
        EDGE,
        BAD_EDGE,
      );
    },
  );
});

describe("recording with invalid middleware entries", () => {
  it.each([
    '{"shop":{"name":"pages/shop"}}',
    '{"/shop":false}',
    '{"/shop":null}',
    '{"/shop":{"name":["pages/shop"]}}',
    '{"/shop":{"name":false}}',
    '{"/shop":{"name":"pages/"}}',
    '{"/shop":{"name":"other/pages/index"}}',
    String.raw`{"/shop":{"name":"pages/\u0000index"}}`,
    String.raw`{"/shop":{"name":"app/\ud800"}}`,
    '{"/shop":{"name":"pages/shop"},"/other":{"name":"pages/shop"}}',
  ])("refuses incomplete or ambiguous edge names %s", async (entries) => {
    expect.hasAssertions();

    await refuse({ middleware: `{"functions":${entries}}` }, EDGE, BAD_EDGE);
  });

  it("accepts an empty functions mapping when no edge page needs it", async () => {
    expect.hasAssertions();

    await expect(
      record({ middleware: '{"functions":{}}' }),
    ).resolves.toStrictEqual({
      ok: true,
      value: HEADER,
    });
  });
});
