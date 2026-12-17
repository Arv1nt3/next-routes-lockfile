import {
  NEVER,
  buildOf,
  every,
  functionsOf,
  handlersOf,
  pagesOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
  withFacts,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { BuildResult } from "./build-result.js";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const ONE_PATH = 1;
const TWO_PATHS = 2;

const PRODUCT = "/products/[id]";
const TREE = "/products/one.segments/_tree.segment.rsc";
const FULL = "/products/one.segments/_full.segment.rsc";
const LOGO = "/products/one.segments/logo.segment.rsc";
const FIRST = "/products/one";
const SECOND = "/products/two";

const productsWith = (...handlers: readonly string[]): BuildResult =>
  withFacts(
    buildOf({
      appPages: functionsOf(PRODUCT),
      appRoutes: handlersOf(...handlers),
      prerenders: [
        prerenderOf(FIRST, NEVER, PRODUCT),
        prerenderOf(TREE, NEVER, PRODUCT),
        prerenderOf(FULL, NEVER, PRODUCT),
        prerenderOf(SECOND, NEVER, PRODUCT),
        placeholderOf(PRODUCT),
      ],
    }),
    {
      appRouterRoutes: [PRODUCT, ...handlers],
      handlerRoutes: handlers,
      pathOwners: { [FIRST]: PRODUCT, [SECOND]: PRODUCT },
      renderedPaths: [FIRST, SECOND],
    },
  );

interface HandlerCase {
  readonly handlers: readonly string[];
  readonly names: string;
}

describe("classifyRoutes handlers named like segment payloads", () => {
  it.each<HandlerCase>(
    [[], [TREE], [FULL], [FULL, TREE], [LOGO]].map(
      (handlers: readonly string[]) => ({
        handlers,
        names: handlers.join(", "),
      }),
    ),
  )("counts the two product paths with handlers '$names'", ({ handlers }) => {
    expect.hasAssertions();

    expect(classifyRoutes(productsWith(...handlers))).toStrictEqual([
      routeOf(PRODUCT, "static", { paths: TWO_PATHS }),
      ...handlers.map((handler) => routeOf(handler, "dynamic")),
    ]);
  });

  it("keeps a segment name rendered for its own handler", () => {
    expect.hasAssertions();

    const products = productsWith(TREE);
    const build = {
      ...products,
      outputs: {
        ...products.outputs,
        prerenders: [
          ...products.outputs.prerenders,
          prerenderOf(TREE, every(ONE_MINUTE)),
        ],
      },
      pathOwners: { ...products.pathOwners, [TREE]: TREE },
      renderedPaths: [...products.renderedPaths, TREE],
    };

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(PRODUCT, "static", { paths: TWO_PATHS }),
      routeOf(TREE, "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });
});

describe("classifyRoutes other uses of segment payload names", () => {
  it("uses the same handler source for a segment name and its payload", () => {
    expect.hasAssertions();

    const sourcePage = `${TREE}/route`;
    const payload = `${TREE}.rsc`;

    expect(handlersOf(TREE)).toStrictEqual([
      { id: TREE, pathname: TREE, sourcePage },
      { id: payload, pathname: payload, sourcePage },
    ]);
  });

  it("counts a value that the manifest assigns to its route", () => {
    expect.hasAssertions();

    const route = "/products/[...parts]";
    const build = withFacts(
      buildOf({
        appPages: functionsOf(route),
        prerenders: [prerenderOf(TREE, NEVER, route)],
      }),
      {
        pathOwners: { [TREE]: route },
        renderedPaths: [TREE],
      },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "static", { paths: ONE_PATH }),
    ]);
  });

  it("keeps a page with no source route out of another route's count", () => {
    expect.hasAssertions();

    const products = productsWith();
    const build = {
      ...products,
      outputs: {
        ...products.outputs,
        pages: pagesOf(TREE),
        prerenders: [
          ...products.outputs.prerenders,
          prerenderOf(TREE, every(ONE_MINUTE)),
        ],
      },
      renderedPaths: [...products.renderedPaths, TREE],
    };

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(PRODUCT, "static", { paths: TWO_PATHS }),
      routeOf(TREE, "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });
});
