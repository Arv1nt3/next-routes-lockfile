import { describe, expect, it, vi } from "vitest";
import { largestOf, smallestOf } from "./numbers.js";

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
