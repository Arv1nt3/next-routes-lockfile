import type { Revalidate, Route } from "./route.js";
import { describe, expect, it, vi } from "vitest";
import { isSameRoute } from "./route.js";

vi.setConfig({ testTimeout: 1000 });

const MINUTE = 60;
const HOUR = 3600;
const TWO_PATHS = 2;
const TIMES: Revalidate = { max: HOUR, min: MINUTE };

const blog: Route = {
  mode: "isr",
  paths: TWO_PATHS,
  revalidate: TIMES,
  route: "/blog/[slug]",
};

// A copy of the route with one field set to another value, which may be of
// another type, as code in JavaScript can pass.
const withField = (field: string, value: unknown): Route => {
  const route = { ...blog, revalidate: { ...TIMES } };
  Reflect.set(route, field, value);
  return route;
};

// A copy of the route whose revalidation time has one bound set to a value.
const withTime = (bound: string, value: unknown): Route => {
  const revalidate = { ...TIMES };
  Reflect.set(revalidate, bound, value);
  return { ...blog, revalidate };
};

describe(isSameRoute, () => {
  it("takes a route with the same fields for the same", () => {
    expect.hasAssertions();

    expect(isSameRoute(blog, withField("route", blog.route))).toBe(true);
    expect(
      isSameRoute(
        { ...blog, revalidate: undefined },
        { ...blog, revalidate: undefined },
      ),
    ).toBe(true);
  });

  it("takes no route for another", () => {
    expect.hasAssertions();

    expect(isSameRoute(blog)).toBe(false);
  });

  it.each<readonly [string, Route]>([
    ["name", withField("route", "/news/[slug]")],
    ["mode", withField("mode", "ppr")],
    ["number of paths", withField("paths", String(TWO_PATHS))],
    ["shortest time", withTime("min", String(MINUTE))],
    ["longest time", withTime("max", String(HOUR))],
    ["absent time", { ...blog, revalidate: undefined }],
  ])("tells a route with another %s apart", (_field, other) => {
    expect.hasAssertions();

    expect(isSameRoute(blog, other)).toBe(false);
  });
});
