import type {
  BuildResult,
  PathOwners,
  PrerenderFallback,
} from "./build-result.js";
import {
  NEVER,
  buildOf,
  every,
  functionsOf,
  pagesOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
  withFacts,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "./lockfile.js";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_PATH = 1;
const THREE_PATHS = 3;
const ONE_MINUTE = 60;
const ONE_HOUR = 3600;
const SLUG_SECONDS = 61;
const GUIDE_SECONDS = 75;
const NEW_SECONDS = 76;
const OLD_MIDDLE = 180;
const NEW_MIDDLE = 90;
const OUTSIDE_RANGE = 3601;
const GUIDE = "/guide";
const PAYLOAD = "/guide.rsc";
const PARAMETER = "/duo/[slug]";
const SIBLING = "/duo/one";

describe("classifyRoutes values that name a sibling's payload", () => {
  it("uses the same source for a page and its payload in the build", () => {
    expect.hasAssertions();

    expect(functionsOf(GUIDE)).toStrictEqual([
      { id: PAYLOAD, pathname: PAYLOAD, sourcePage: "/guide/page" },
      { id: GUIDE, pathname: GUIDE, sourcePage: "/guide/page" },
    ]);
    expect(functionsOf("/", "/index").map(({ id }) => id)).toStrictEqual([
      "/index.rsc",
      "/",
      "/index/index.rsc",
      "/index",
    ]);
  });

  it.each(["/duo/one.rsc", "/duo/two.rsc"])(
    "counts %s as a path without adding a route",
    (path) => {
      expect.hasAssertions();

      const outputs = {
        appPages: functionsOf(SIBLING, PARAMETER),
        prerenders: [
          prerenderOf(path, every(SLUG_SECONDS), PARAMETER),
          placeholderOf(PARAMETER),
        ],
      };
      const build = withFacts(buildOf(outputs), {
        appRouterRoutes: [SIBLING, PARAMETER],
        pathOwners: { [path]: PARAMETER },
        renderedPaths: [path],
      });

      expect(classifyRoutes(build)).toStrictEqual([
        routeOf(PARAMETER, "isr", {
          paths: ONE_PATH,
          revalidate: spanOf(SLUG_SECONDS),
        }),
        routeOf(SIBLING, "dynamic"),
      ]);
    },
  );
});

const mixedBuild = (fallback?: PrerenderFallback): BuildResult => {
  const pages = fallback === undefined ? [] : [prerenderOf(PAYLOAD, fallback)];
  return withFacts(
    buildOf({
      appPages: functionsOf(GUIDE),
      pages: pagesOf(PAYLOAD),
      prerenders: [
        prerenderOf(GUIDE, NEVER),
        prerenderOf(PAYLOAD, NEVER, GUIDE),
        ...pages,
      ],
      staticFiles: [
        staticFileOf("/guide.rsc.rsc", "server", "rsc-fallback.json"),
      ],
    }),
    {
      appRouterRoutes: [GUIDE],
      dataRoutes: [PAYLOAD],
      pathOwners: { [GUIDE]: GUIDE },
      renderedPaths: [GUIDE, ...pages.map(({ id }) => id)],
    },
  );
};

describe("classifyRoutes a page that shares the id of an App Router payload", () => {
  it("does not apply an empty App shell to a separate Pages prerender", () => {
    expect.hasAssertions();

    const build = withFacts(mixedBuild(every(GUIDE_SECONDS)), {
      emptyShells: [PAYLOAD],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(GUIDE, "static"),
      routeOf(PAYLOAD, "isr", { revalidate: spanOf(GUIDE_SECONDS) }),
    ]);
  });

  it.each([GUIDE_SECONDS, NEW_SECONDS])(
    "keeps the Pages Router revalidation time of %i seconds",
    (seconds) => {
      expect.hasAssertions();

      const build = mixedBuild(every(seconds));

      expect(classifyRoutes(build)).toStrictEqual([
        routeOf(GUIDE, "static"),
        routeOf(PAYLOAD, "isr", { revalidate: spanOf(seconds) }),
      ]);
    },
  );

  it("distinguishes a static page and one rendered on request", () => {
    expect.hasAssertions();

    expect(classifyRoutes(mixedBuild(NEVER))).toStrictEqual([
      routeOf(GUIDE, "static"),
      routeOf(PAYLOAD, "static"),
    ]);
    expect(classifyRoutes(mixedBuild())).toStrictEqual([
      routeOf(GUIDE, "static"),
      routeOf(PAYLOAD, "dynamic"),
    ]);
  });
});

describe("classifyRoutes a payload whose parent has no matching prerender", () => {
  it("keeps the payload of an App page at /index away from the Pages home page", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/index"),
      pages: pagesOf("/index"),
      prerenders: [
        prerenderOf("/index", NEVER),
        prerenderOf("/index/index.rsc", NEVER, "/index"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "dynamic"),
      routeOf("/index", "static"),
    ]);
  });

  it("recognizes a known payload even if its path has no output", () => {
    expect.hasAssertions();

    const data = "/duo/missing.rsc";
    const build = withFacts(
      buildOf({
        appPages: functionsOf(PARAMETER),
        prerenders: [prerenderOf(data, NEVER, PARAMETER)],
      }),
      { dataRoutes: [data] },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(PARAMETER, "dynamic"),
    ]);
  });

  it("keeps a prerender when the App Router page has only a function", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf(GUIDE),
      pages: pagesOf(PAYLOAD),
      prerenders: [prerenderOf(PAYLOAD, NEVER)],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(GUIDE, "dynamic"),
      routeOf(PAYLOAD, "static"),
    ]);
  });
});

const PATTERN = "/tags/[slug]/sitemap.xml";
const LITERAL = "/tags/-/sitemap.xml";
const SITEMAP = staticFileOf(LITERAL, "server", "app", "sitemap.xml.body");

interface HandlerCase {
  readonly handlers: readonly string[];
  readonly kind: string;
  readonly pathOwners: PathOwners;
}

describe("classifyRoutes a literal dash beside a parameter", () => {
  it.each<HandlerCase>([
    {
      handlers: [PATTERN, LITERAL],
      kind: "two handlers and a literal owner",
      pathOwners: { [LITERAL]: LITERAL },
    },
    {
      handlers: [PATTERN],
      kind: "only the parameterized handler and a literal owner",
      pathOwners: { [LITERAL]: LITERAL },
    },
    {
      handlers: [PATTERN, LITERAL],
      kind: "two handlers and no owner",
      pathOwners: {},
    },
  ])("keeps a separate handler with $kind", ({ handlers, pathOwners }) => {
    expect.hasAssertions();

    const build = withFacts(buildOf({ staticFiles: [SITEMAP] }), {
      handlerRoutes: handlers,
      pathOwners,
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(LITERAL, "static"),
      routeOf(PATTERN, "dynamic"),
    ]);
  });

  it("uses one row for a dash that represents a parameter", () => {
    expect.hasAssertions();

    const build = withFacts(buildOf({ staticFiles: [SITEMAP] }), {
      appRouterRoutes: [PATTERN],
      handlerRoutes: [PATTERN],
      pathOwners: { [LITERAL]: PATTERN },
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf(LITERAL, "static")]);
  });
});

const rangeOf = (middle: PrerenderFallback): readonly Route[] => {
  const build = buildOf({
    appPages: functionsOf(PARAMETER),
    prerenders: [
      prerenderOf("/duo/a", every(ONE_MINUTE), PARAMETER),
      prerenderOf("/duo/b", middle, PARAMETER),
      prerenderOf("/duo/c", every(ONE_HOUR), PARAMETER),
    ],
  });
  return classifyRoutes(build);
};

describe("classifyRoutes the revalidation range of a route", () => {
  it("records the path count and the two ends of the interval", () => {
    expect.hasAssertions();

    const range = [
      routeOf(PARAMETER, "isr", {
        paths: THREE_PATHS,
        revalidate: spanOf(ONE_MINUTE, ONE_HOUR),
      }),
    ];

    expect(rangeOf(every(OLD_MIDDLE))).toStrictEqual(range);
    expect(rangeOf(every(NEW_MIDDLE))).toStrictEqual(range);
    expect(rangeOf(NEVER)).toStrictEqual(range);
    expect(rangeOf(every(OUTSIDE_RANGE))).toStrictEqual([
      routeOf(PARAMETER, "isr", {
        paths: THREE_PATHS,
        revalidate: spanOf(ONE_MINUTE, OUTSIDE_RANGE),
      }),
    ]);
  });
});
