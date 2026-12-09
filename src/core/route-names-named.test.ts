import { describe, expect, it, vi } from "vitest";
import { pathTestOf, routeTestsOf } from "./route-names.js";

vi.setConfig({ testTimeout: 1000 });

// Names that the manifests of a build give a route or a rendered path. Next.js
// lists a payload or a shell beside each, and a name of this kind looks like
// one of them.
describe("routeTestsOf for names the manifests give", () => {
  const named = new Set([
    "/guide.rsc",
    "/chapters/one.rsc",
    "/manual.segments/reference.segment.rsc",
  ]);
  const isAppRoute = routeTestsOf(
    ["/guide", "/guide.rsc", "/guide.rsc.rsc", "/chapters/one"],
    (name) => named.has(name),
  ).app;

  it.each([...named])(
    "takes %s for a route, whatever it looks like",
    (name) => {
      expect.hasAssertions();
      expect(isAppRoute(name)).toBe(true);
    },
  );

  it("still takes the payloads of those routes for payloads", () => {
    expect.hasAssertions();
    expect(isAppRoute("/guide.rsc.rsc")).toBe(false);
  });
});

describe("pathTestOf for paths that the prerender manifest lists", () => {
  it("takes a path that the prerender manifest lists for a path, whatever its values", () => {
    expect.hasAssertions();

    const isPath = pathTestOf(
      "/catalog/[group]/[id]",
      (id) => id === "/catalog/first/[group]",
    );

    expect(isPath("/catalog/first/[group]")).toBe(true);
    expect(isPath("/catalog/[group]/[id]")).toBe(false);
  });
});
