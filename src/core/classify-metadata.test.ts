import type { BuildResult, RevalidateTimes } from "./build-result.js";
import {
  buildOf,
  every,
  functionsOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const ONE_HOUR = 3600;

// Where Next.js keeps a metadata file once an adapter is attached.
const SITEMAP = staticFileOf(
  "/sitemap.xml",
  "server",
  "route-cache",
  "APP_ROUTE",
  "sitemap.xml.body",
);

// A build whose prerender manifest says how often these routes revalidate.
const withTimes = (
  build: BuildResult,
  times: RevalidateTimes,
): BuildResult => ({
  ...build,
  revalidateTimes: times,
});

describe("classifyRoutes metadata files", () => {
  it("classifies a file that revalidates as ISR with the interval of the manifest", () => {
    expect.hasAssertions();

    const build = withTimes(buildOf({ staticFiles: [SITEMAP] }), {
      "/sitemap.xml": ONE_HOUR,
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/sitemap.xml", "isr", { revalidate: spanOf(ONE_HOUR) }),
    ]);
  });

  it("classifies a file as static when the manifest has no interval for it", () => {
    expect.hasAssertions();

    const build = withTimes(buildOf({ staticFiles: [SITEMAP] }), {
      "/robots.txt": ONE_HOUR,
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/sitemap.xml", "static"),
    ]);
  });
});

describe("classifyRoutes routes that are more than a file", () => {
  it("takes the interval of a prerender from the prerender itself", () => {
    expect.hasAssertions();

    const feed = prerenderOf("/feed.xml", every(ONE_MINUTE));
    const build = withTimes(buildOf({ prerenders: [feed] }), {
      "/feed.xml": ONE_HOUR,
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/feed.xml", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });

  it("gives no interval to a route that is rendered on request", () => {
    expect.hasAssertions();

    const build = withTimes(
      buildOf({ appRoutes: functionsOf("/sitemap.xml") }),
      {
        "/sitemap.xml": ONE_HOUR,
      },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/sitemap.xml", "dynamic"),
    ]);
  });
});
