import { describe, expect, it, vi } from "vitest";
import { routeLinesOf } from "./lockfile-lines.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const SECOND_LINE = 2;
const THIRD_LINE = 3;

describe(routeLinesOf, () => {
  it("finds the line of every route, by the line breaks the parser reads", () => {
    expect.hasAssertions();

    const lines = routeLinesOf(
      `${HEADER}\r/a static\r\n/my%20page dynamic\n\n/a isr revalidate=5\n`,
    );

    expect([...lines]).toStrictEqual([
      ["/a", SECOND_LINE],
      ["/my page", THIRD_LINE],
    ]);
  });

  it("leaves out the lines that record no route", () => {
    expect.hasAssertions();
    expect(routeLinesOf(`${HEADER}\n# a note\n/50% static\n`).size).toBe(0);
  });
});
