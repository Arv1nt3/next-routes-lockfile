import type { Revalidate, Route } from "./route.js";
import { describe, expect, it, vi } from "vitest";
import { diffRoutes } from "./diff.js";

vi.setConfig({ testTimeout: 1000 });

const MINUTE = 60;
const ONCE = 1;
const HALF_AGAIN = 90;
const TWO_MINUTES = 120;
const FIRST = { max: HALF_AGAIN, min: MINUTE };
const SECOND = { max: TWO_MINUTES, min: HALF_AGAIN };
const WHOLE: Route = {
  mode: "ppr",
  paths: 0,
  revalidate: { max: TWO_MINUTES, min: MINUTE },
  route: "/news/[id]",
};

const alternating = (): Route => {
  let first = true;
  return {
    ...WHOLE,
    get revalidate(): Revalidate {
      const current = first ? FIRST : SECOND;
      first = !first;
      return current;
    },
  };
};

describe("diffRoutes on getters", () => {
  it("never assembles an interval from different reads on either side", () => {
    expect.hasAssertions();

    const now = alternating();
    const was = alternating();

    expect(diffRoutes([WHOLE], [now]).changed[0]?.now).toBe(now);
    expect(diffRoutes([was], [WHOLE]).changed[0]?.was).toBe(was);
  });

  it("uses the name it indexed even when later reads differ", () => {
    expect.hasAssertions();

    const name = vi
      .fn<() => string>()
      .mockReturnValue("/other")
      .mockReturnValueOnce(WHOLE.route);
    const now = {
      ...WHOLE,
      get route(): string {
        return name();
      },
    };

    expect(diffRoutes([WHOLE], [now])).toStrictEqual({
      added: [],
      changed: [],
      removed: [],
    });
    expect(name).toHaveBeenCalledTimes(ONCE);
  });

  it("checks a path count once when deciding whether it is open", () => {
    expect.hasAssertions();

    const paths = vi.fn<() => number>().mockReturnValue(0);
    const was = {
      ...WHOLE,
      get paths(): number {
        return paths();
      },
    };

    expect(diffRoutes([was], [WHOLE]).changed).toStrictEqual([]);
    expect(paths).toHaveBeenCalledTimes(ONCE);
  });
});
