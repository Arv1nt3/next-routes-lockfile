import { countDifferences, diffRoutes, keepOpenPaths } from "./diff.js";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const FIVE_MINUTES = 300;
const ONE_MINUTE = 60;
const TWO_PATHS = 2;
const THREE_PATHS = 3;
const THREE_DIFFERENCES = 3;

const route = (name: string, details: Partial<Route> = {}): Route => ({
  mode: "static",
  paths: undefined,
  revalidate: undefined,
  route: name,
  ...details,
});

const isr = (name: string, seconds: number): Route =>
  route(name, { mode: "isr", revalidate: { max: seconds, min: seconds } });

describe(diffRoutes, () => {
  it("reports nothing when the build matches the lockfile", () => {
    expect.hasAssertions();

    const routes = [route("/"), isr("/blog", ONE_MINUTE)];

    expect(diffRoutes(routes, routes.toReversed())).toStrictEqual({
      added: [],
      changed: [],
      removed: [],
    });
  });

  it("reports a route only the build has as added, in build order", () => {
    expect.hasAssertions();

    const built = [route("/new/b"), route("/"), route("/new/a")];

    expect(diffRoutes([route("/")], built)).toStrictEqual({
      added: [route("/new/b"), route("/new/a")],
      changed: [],
      removed: [],
    });
  });

  it("reports a route only the lockfile has as removed, in lockfile order", () => {
    expect.hasAssertions();

    const locked = [route("/old/b"), route("/"), route("/old/a")];

    expect(diffRoutes(locked, [route("/")])).toStrictEqual({
      added: [],
      changed: [],
      removed: [route("/old/b"), route("/old/a")],
    });
  });
});

describe("diffRoutes changes", () => {
  it("reports a route whose mode differs as changed", () => {
    expect.hasAssertions();

    const was = isr("/blog", ONE_MINUTE);
    const now = route("/blog", { mode: "dynamic" });

    expect(diffRoutes([route("/"), was], [now, route("/")])).toStrictEqual({
      added: [],
      changed: [{ now, was }],
      removed: [],
    });
  });

  it.each([
    [
      "revalidate interval",
      isr("/blog", ONE_MINUTE),
      isr("/blog", FIVE_MINUTES),
    ],
    [
      "path count",
      route("/docs/[id]", { paths: TWO_PATHS }),
      route("/docs/[id]", { paths: THREE_PATHS }),
    ],
  ])("reports a route whose %s differs as changed", (_name, was, now) => {
    expect.hasAssertions();

    expect(diffRoutes([was], [now]).changed).toStrictEqual([{ now, was }]);
  });

  it("lists changed routes in lockfile order", () => {
    expect.hasAssertions();

    const locked = [isr("/b", ONE_MINUTE), isr("/a", ONE_MINUTE)];
    const built = [isr("/a", FIVE_MINUTES), isr("/b", FIVE_MINUTES)];

    expect(
      diffRoutes(locked, built).changed.map((change) => change.was.route),
    ).toStrictEqual(["/b", "/a"]);
  });
});

describe("diffRoutes with an open path count", () => {
  const open = route("/docs/[id]", { paths: "*" });

  it.each([0, THREE_PATHS])(
    "accepts %d paths for a route recorded with any number of paths",
    (paths) => {
      expect.hasAssertions();

      const built = [route("/docs/[id]", { paths })];

      expect(diffRoutes([open], built).changed).toStrictEqual([]);
    },
  );

  it("still reports another mode for such a route", () => {
    expect.hasAssertions();

    const now = route("/docs/[id]", { mode: "ppr", paths: THREE_PATHS });

    expect(diffRoutes([open], [now]).changed).toStrictEqual([
      { now, was: open },
    ]);
  });

  it("reports such a route when it has no paths at all any more", () => {
    expect.hasAssertions();

    const now = route("/docs/[id]");

    expect(diffRoutes([open], [now]).changed).toStrictEqual([
      { now, was: open },
    ]);
  });
});

describe(keepOpenPaths, () => {
  const open = route("/docs/[id]", { paths: "*" });

  it("keeps an open path count for a route that still has paths", () => {
    expect.hasAssertions();

    const built = [route("/docs/[id]", { paths: THREE_PATHS })];

    expect(keepOpenPaths([open], built)).toStrictEqual([open]);
  });

  it("leaves every other route as the build gave it, in build order", () => {
    expect.hasAssertions();

    const locked = [open, route("/blog/[slug]", { paths: TWO_PATHS })];
    const built = [
      route("/new/[id]", { paths: TWO_PATHS }),
      route("/docs/[id]", { mode: "dynamic" }),
      route("/blog/[slug]", { paths: THREE_PATHS }),
    ];

    expect(keepOpenPaths(locked, built)).toStrictEqual(built);
  });
});

describe(countDifferences, () => {
  it("is zero for a build that matches", () => {
    expect.hasAssertions();

    const diff = diffRoutes([route("/")], [route("/")]);

    expect(countDifferences(diff)).toBe(0);
  });

  it("adds up added, changed and removed routes", () => {
    expect.hasAssertions();

    const locked = [route("/gone"), isr("/blog", ONE_MINUTE)];
    const built = [isr("/blog", FIVE_MINUTES), route("/new")];

    expect(countDifferences(diffRoutes(locked, built))).toBe(THREE_DIFFERENCES);
  });
});
