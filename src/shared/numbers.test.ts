import { describe, expect, it, vi } from "vitest";
import { largestOf, largestPassing, smallestOf } from "./numbers.js";

vi.setConfig({ testTimeout: 1000 });

const SMALLEST = 3;
const MIDDLE = 4;
const LARGEST = 9;
const VALUES = [SMALLEST, LARGEST, MIDDLE];
const NONE: readonly number[] = [];
const BOUND = 6;

// More items than a call takes arguments: spread into `Math.max`, they
// overflow the stack. The value to find comes after them.
const MANY = 500_000;
const padding = Array.from({ length: MANY }, () => MIDDLE);

describe(largestOf, () => {
  it("finds the largest value", () => {
    expect.hasAssertions();
    expect(largestOf(VALUES, SMALLEST)).toBe(LARGEST);
  });

  it("gives the floor when no value is larger", () => {
    expect.hasAssertions();
    expect(largestOf(NONE, BOUND)).toBe(BOUND);
    expect(largestOf([SMALLEST, MIDDLE], BOUND)).toBe(BOUND);
  });

  it("holds for more values than a call takes arguments", () => {
    expect.hasAssertions();
    expect(largestOf([...padding, LARGEST], SMALLEST)).toBe(LARGEST);
  });
});

describe(largestPassing, () => {
  const LIMIT = 1_000_000;
  // Halving a range of a million takes about twenty questions.
  const QUESTIONS = 21;

  it("finds the largest value that passes", () => {
    expect.hasAssertions();
    expect(largestPassing(LARGEST, (value) => value <= MIDDLE)).toBe(MIDDLE);
  });

  it("gives the limit when every value passes", () => {
    expect.hasAssertions();
    expect(largestPassing(LARGEST, () => true)).toBe(LARGEST);
  });

  it("gives 0 when no value passes", () => {
    expect.hasAssertions();
    expect(largestPassing(LARGEST, () => false)).toBe(0);
  });

  it("asks about only a few of the values", () => {
    expect.hasAssertions();

    const asked: number[] = [];
    const found = largestPassing(LIMIT, (value) => {
      asked.push(value);
      return value <= BOUND;
    });

    expect(found).toBe(BOUND);
    expect(asked.length).toBeLessThanOrEqual(QUESTIONS);
  });
});

// The last two safe integers differ by one but their sum rounds down.
// A valid search narrows the interval on every question.
describe("binary search progress", () => {
  it.each([0, MIDDLE, Number.MAX_SAFE_INTEGER])(
    "converges without asking about %i or any other value twice",
    (bound) => {
      expect.hasAssertions();

      const asked = new Set<number>();
      const found = largestPassing(Number.MAX_SAFE_INTEGER, (value) => {
        expect(Number.isSafeInteger(value)).toBe(true);
        expect(value).toBeGreaterThan(0);
        expect(asked.has(value)).toBe(false);

        asked.add(value);
        return value <= bound;
      });

      expect(found).toBe(bound);
    },
  );

  it("asks nothing for an empty range", () => {
    expect.hasAssertions();

    const passes = vi.fn<() => boolean>();

    expect(largestPassing(0, passes)).toBe(0);
    expect(passes).not.toHaveBeenCalled();
  });
});

describe(smallestOf, () => {
  it("finds the smallest value", () => {
    expect.hasAssertions();
    expect(smallestOf(VALUES, LARGEST)).toBe(SMALLEST);
  });

  it("gives the ceiling when no value is smaller", () => {
    expect.hasAssertions();
    expect(smallestOf(NONE, BOUND)).toBe(BOUND);
    expect(smallestOf([LARGEST], BOUND)).toBe(BOUND);
  });

  it("holds for more values than a call takes arguments", () => {
    expect.hasAssertions();
    expect(smallestOf([...padding, SMALLEST], LARGEST)).toBe(SMALLEST);
  });
});
