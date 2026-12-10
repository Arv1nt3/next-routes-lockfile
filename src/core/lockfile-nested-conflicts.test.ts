import { describe, expect, it, vi } from "vitest";
import type { Route } from "./lockfile.js";
import { openRoutesOf } from "./lockfile-lines.js";
import { outsideMergeBases } from "./lockfile-text.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
// A route whose line leaves the number of paths open.
const items: Route = {
  mode: "static",
  paths: "*",
  revalidate: undefined,
  route: "/items/[id]",
};

const linesOf = (...counts: readonly string[]): string[] =>
  counts.map((count) => `/items/[id] static paths=${count}`);

// What Git wrote when a second merge met a file that still held a conflict
// from the first one: the old conflict, with markers of 7 characters, inside
// the first side of a new one with markers of 12. Only the merge base of the
// old conflict left the paths open.
const NESTED_BY_GIT = [
  HEADER,
  "<<<<<<<<<<<< outer-ours.lock",
  "<<<<<<< inner-ours.lock",
  "/items/[id] static paths=1",
  "||||||| inner-base.lock",
  "/items/[id] static paths=*",
  "=======",
  "/items/[id] static paths=2",
  ">>>>>>> inner-theirs.lock",
  "|||||||||||| outer-base.lock",
  "/items/[id] static paths=3",
  "============",
  "/items/[id] static paths=4",
  ">>>>>>>>>>>> outer-theirs.lock",
];

describe("outsideMergeBases in a conflict inside another one", () => {
  it("leaves out the merge base of both conflicts", () => {
    expect.hasAssertions();

    expect(outsideMergeBases(NESTED_BY_GIT)).toStrictEqual([
      HEADER,
      "<<<<<<<<<<<< outer-ours.lock",
      "<<<<<<< inner-ours.lock",
      "/items/[id] static paths=1",
      "=======",
      "/items/[id] static paths=2",
      ">>>>>>> inner-theirs.lock",
      "============",
      "/items/[id] static paths=4",
      ">>>>>>>>>>>> outer-theirs.lock",
    ]);
    expect(openRoutesOf(NESTED_BY_GIT.join("\n"))).toStrictEqual([]);
  });

  it("tells apart two conflicts whose markers have the same size", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<< outer",
      "<<<<<<< inner",
      ...linesOf("*"),
      "|||||||",
      ...linesOf("*"),
      "=======",
      ...linesOf("1"),
      ">>>>>>> inner",
      "|||||||",
      ...linesOf("*"),
      "=======",
      ...linesOf("2"),
      ">>>>>>> outer",
    ];

    expect(openRoutesOf([HEADER, ...lines].join("\n"))).toStrictEqual([items]);
  });
});

describe("outsideMergeBases in a merge base that holds markers", () => {
  it("leaves out every line of the merge base, markers included", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<<<< ours",
      ...linesOf("2"),
      "||||||||| base",
      "<<<<<<< old",
      ...linesOf("*"),
      "=======",
      ">>>>>>> old",
      "=========",
      ...linesOf("3"),
      ">>>>>>>>> theirs",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<<<<<<<< ours",
      ...linesOf("2"),
      "=========",
      ...linesOf("3"),
      ">>>>>>>>> theirs",
    ]);
  });

  it("starts no conflict at a marker that the merge base holds alone", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<<<< ours",
      "||||||||| base",
      "<<<<<<<<< old",
      ...linesOf("*"),
      "=========",
      ...linesOf("3"),
      ">>>>>>>>> theirs",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<<<<<<<< ours",
      "=========",
      ...linesOf("3"),
      ">>>>>>>>> theirs",
    ]);
  });
});

// What `git merge-file -p --diff3` wrote when the merge base of a file was
// itself a lockfile with a conflict in it, all with markers of 7 characters.
// Only the old conflict in the merge base left the paths open.
const BASE_WITH_CONFLICT = [
  HEADER,
  "<<<<<<< ours.lock",
  ...linesOf("1"),
  "||||||| older.lock",
  "<<<<<<< old-ours",
  ...linesOf("4"),
  "||||||| old-base",
  ...linesOf("5"),
  "=======",
  ...linesOf("*"),
  ">>>>>>> old-theirs",
  "=======",
  ...linesOf("3"),
  ">>>>>>> theirs.lock",
];

describe("outsideMergeBases in a merge base that holds a whole conflict", () => {
  it("leaves out that conflict with the merge base", () => {
    expect.hasAssertions();

    expect(outsideMergeBases(BASE_WITH_CONFLICT)).toStrictEqual([
      HEADER,
      "<<<<<<< ours.lock",
      ...linesOf("1"),
      "=======",
      ...linesOf("3"),
      ">>>>>>> theirs.lock",
    ]);
    expect(openRoutesOf(BASE_WITH_CONFLICT.join("\n"))).toStrictEqual([]);
  });

  it("leaves out two such conflicts, one without a merge base", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<< ours",
      "|||||||",
      "<<<<<<< first",
      ...linesOf("4"),
      "=======",
      ...linesOf("*"),
      ">>>>>>> first",
      "<<<<<<< second",
      ...linesOf("*"),
      "|||||||",
      ...linesOf("5"),
      "=======",
      ...linesOf("6"),
      ">>>>>>> second",
      "=======",
      ...linesOf("3"),
      ">>>>>>> theirs",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<<<<<< ours",
      "=======",
      ...linesOf("3"),
      ">>>>>>> theirs",
    ]);
  });
});

describe("outsideMergeBases at a marker alone in a merge base", () => {
  it("reads a marker whose conflict does not follow as a line of it", () => {
    expect.hasAssertions();

    const after = [
      "=======",
      "<<<<<<< new",
      ...linesOf("2"),
      "=======",
      ...linesOf("*"),
      ">>>>>>> new",
      ">>>>>>> theirs",
    ];
    const before = [
      "<<<<<<< earlier",
      ...linesOf("1"),
      "=======",
      ">>>>>>> earlier",
      "<<<<<<< ours",
    ];
    const lines = [...before, "|||||||", "<<<<<<< old", ...after];

    expect(outsideMergeBases(lines)).toStrictEqual([...before, ...after]);
  });
});

describe("outsideMergeBases at the end of a conflict", () => {
  it("leaves out an empty line of a merge base", () => {
    expect.hasAssertions();

    const lines = ["<<< a", "||| b", "", ...linesOf("*"), "===", ">>> c"];

    expect(outsideMergeBases(lines)).toStrictEqual(["<<< a", "===", ">>> c"]);
  });

  it("reads a bar after the end of a conflict as an ordinary line", () => {
    expect.hasAssertions();

    const conflict = ["<<< a", "||| b", ...linesOf("*"), "===", ">>> c"];
    const after = ["||| d", ...linesOf("*"), "==="];

    expect(outsideMergeBases([...conflict, ...after])).toStrictEqual([
      "<<< a",
      "===",
      ">>> c",
      ...after,
    ]);
  });
});

describe("outsideMergeBases after a conflict left open inside another", () => {
  it("ends both at the end of the outer one", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<<<< ours",
      "<<<<<<< never ended",
      ">>>>>>>>> theirs",
      "<<<<<<< next",
      "|||||||",
      ...linesOf("*"),
      "=======",
      ">>>>>>> next",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<<<<<<<< ours",
      "<<<<<<< never ended",
      ">>>>>>>>> theirs",
      "<<<<<<< next",
      "=======",
      ">>>>>>> next",
    ]);
  });
});
