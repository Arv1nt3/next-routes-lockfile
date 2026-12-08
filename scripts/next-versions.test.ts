import {
  OLDEST_NEXT_VERSION,
  printNextMatrix,
  selectNextVersions,
} from "./next-versions.ts";
import { describe, expect, it, vi } from "vitest";
import { MINIMUM_NEXT_VERSION } from "../src/build/next-install.ts";

vi.setConfig({ testTimeout: 5000 });

const EXIT_INCOMPLETE = 1;
const EXIT_USAGE = 2;

// Out of order, with canaries, release candidates and versions older than
// the oldest supported one, as npm lists them in part.
const PUBLISHED = [
  "15.5.4",
  "16.1.7",
  "16.2.0-canary.80",
  "16.2.0",
  "16.2.12",
  "16.2.2",
  "16.10.0",
  "16.9.3",
  "16.9.10",
  "16.3.0-rc.1",
  "16.3.1",
  "16.3.0",
  "17.0.0-canary.1",
  "17.0.0",
  "17.0.1",
  "17.1.0",
];

describe(selectNextVersions, () => {
  it("picks every release since the oldest supported one in all", () => {
    expect.hasAssertions();

    expect(selectNextVersions(PUBLISHED, "all")).toStrictEqual([
      "16.2.0",
      "16.2.2",
      "16.2.12",
      "16.3.0",
      "16.3.1",
      "16.9.3",
      "16.9.10",
      "16.10.0",
      "17.0.0",
      "17.0.1",
      "17.1.0",
    ]);
  });

  it("picks the oldest supported release and the newest patch of every minor in some", () => {
    expect.hasAssertions();

    expect(selectNextVersions(PUBLISHED, "some")).toStrictEqual([
      "16.2.0",
      "16.2.12",
      "16.3.1",
      "16.9.10",
      "16.10.0",
      "17.0.1",
      "17.1.0",
    ]);
  });

  it("names the oldest supported release once when it is the newest of its minor", () => {
    expect.hasAssertions();

    expect(selectNextVersions(["16.2.0", "16.3.0"], "some")).toStrictEqual([
      "16.2.0",
      "16.3.0",
    ]);
  });

  it("starts at the oldest version that the command accepts", () => {
    expect.hasAssertions();

    expect(OLDEST_NEXT_VERSION).toBe(MINIMUM_NEXT_VERSION);
  });
});

describe(printNextMatrix, () => {
  it("prints the picked releases and canary as a JSON list", () => {
    expect.hasAssertions();

    const output = { write: vi.fn<(text: string) => void>() };
    const errors = { write: vi.fn<(text: string) => void>() };

    expect(printNextMatrix(["some", ...PUBLISHED], output, errors)).toBe(0);
    expect(output.write).toHaveBeenCalledExactlyOnceWith(
      '["16.2.0","16.2.12","16.3.1","16.9.10","16.10.0","17.0.1","17.1.0","canary"]\n',
    );
    expect(errors.write).not.toHaveBeenCalled();
  });

  it.each(["", "every"])("refuses the mode %j", (mode) => {
    expect.hasAssertions();

    const output = { write: vi.fn<(text: string) => void>() };
    const errors = { write: vi.fn<(text: string) => void>() };

    expect(printNextMatrix([mode], output, errors)).toBe(EXIT_USAGE);
    expect(errors.write).toHaveBeenCalledExactlyOnceWith(
      `"${mode}" is not a mode. Give all or some, then the versions of Next.js: node scripts/next-matrix.ts some $(npm view next versions --json | jq --raw-output '.[]')\n`,
    );
    expect(output.write).not.toHaveBeenCalled();
  });

  it("refuses a list without the oldest supported release", () => {
    expect.hasAssertions();

    const output = { write: vi.fn<(text: string) => void>() };
    const errors = { write: vi.fn<(text: string) => void>() };

    expect(printNextMatrix(["all", "16.3.0"], output, errors)).toBe(
      EXIT_INCOMPLETE,
    );
    expect(errors.write).toHaveBeenCalledExactlyOnceWith(
      "The versions of Next.js given do not include 16.2.0, so the list from npm is not complete, and a matrix built from it would leave versions out. Run the job again.\n",
    );
    expect(output.write).not.toHaveBeenCalled();
  });
});
