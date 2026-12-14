import { describe, expect, it, vi } from "vitest";
import { parseLockfile, serializeLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const LEFT = "/b/[id] static paths=1";
const RIGHT = "/b/[id] static paths=2";
const OPEN = "/b/[id] static paths=*";
const BASE = "||||||| base";
const FIRST = ["<<<<<<< ours", LEFT, BASE, "======="];
const SECOND = ["<<<<<<< ours", "=======", RIGHT, ">>>>>>> theirs"];

const problemIn = (rows: readonly string[]): string | undefined => {
  const result = parseLockfile([HEADER, ...rows, ""].join("\n"));
  return result.ok ? undefined : result.problem.kind;
};

// Two real merges, with valid files on both sides. Git can retain a
// separator and an end from one historical hunk and a start from another.
// With the same labels and widths this looks like two complete conflicts.
describe("different Git histories with identical delimiters", () => {
  it.each([
    [...FIRST, OPEN, ">>>>>>> theirs", "/c static", ...SECOND],
    [...FIRST, ">>>>>>> theirs", OPEN, ...SECOND],
    [
      ...FIRST,
      ">>>>>>> theirs",
      "<<<<<<< ours",
      OPEN,
      BASE,
      "=======",
      RIGHT,
      ">>>>>>> theirs",
    ],
    [
      ...FIRST,
      OPEN,
      ">>>>>>> theirs",
      "<<< ours",
      "===",
      ">>> theirs",
      ...SECOND,
    ],
  ] as const)(
    "refuses an ambiguous wildcard in %j",
    (...rows: readonly string[]) => {
      expect.hasAssertions();
      expect(problemIn(rows)).toBe("conflict");
    },
  );

  it.each([
    [...FIRST, OPEN, ">>>>>>> theirs", "<<< ours", "===", RIGHT, ">>> theirs"],
    [...FIRST, ">>>>>>> theirs", ...SECOND, OPEN],
    [...FIRST, "/side static", ">>>>>>> theirs", ...SECOND, OPEN],
    ["/prefix|file static", OPEN, "/|after static", ...SECOND],
    ["<<<<<<< ours", LEFT, "=======", OPEN, ">>>>>>> theirs", ...SECOND],
    [OPEN, ...FIRST, OPEN, ">>>>>>> theirs", ...SECOND],
  ] as const)(
    "retains unambiguous choices in %j",
    (...rows: readonly string[]) => {
      expect.hasAssertions();
      expect(problemIn(rows)).toBe("content");
    },
  );
});

describe("reading a damaged wildcard policy", () => {
  it.each([
    "/x static\tpaths=*",
    "/x static paths=* # count varies",
    "/x static paths=* revalidate=30",
    "/x static paths=* paths=2",
    "/x static paths=*\u00A0",
    "paths=* without a route",
  ])("protects the damaged field in %j", (row) => {
    expect.hasAssertions();

    expect(problemIn([row])).toBe("conflict");
  });

  it("allows the token in a damaged route name", () => {
    expect.hasAssertions();

    expect(problemIn(["/paths=* unknown"])).toBe("content");
    expect(problemIn(["/x static paths=**"])).toBe("content");
  });

  it("reports a conflict even when another line fails first", () => {
    expect.hasAssertions();

    expect(problemIn(["# note", "/b/[id] isr paths=*"])).toBe("conflict");
  });
});

describe("a damaged marker in a complete merge", () => {
  it.each([
    "|||||||base",
    "|||||||\tbase",
    " ||||||| base",
    "======= stray",
    "<<<<<<<x",
    ">>>>>>>x",
  ])("refuses %j", (marker) => {
    expect.hasAssertions();
    expect(
      problemIn([
        "<<<<<<< ours",
        LEFT,
        marker,
        OPEN,
        "=======",
        RIGHT,
        ">>>>>>> theirs",
      ]),
    ).toBe("conflict");
  });
});

describe("serializeLockfile with changing getters", () => {
  it("cannot add a second route through a value that changes on read", () => {
    expect.hasAssertions();

    const modes = ["static\n/extra static", "static"];
    const route = {
      mode: "static",
      paths: undefined,
      revalidate: undefined,
      route: "/x",
    } as const;
    Object.defineProperty(route, "mode", {
      get(): string | undefined {
        return modes.shift();
      },
    });

    expect(() => serializeLockfile([route])).toThrow(RangeError);
  });
});
