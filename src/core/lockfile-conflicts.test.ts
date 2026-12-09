import { describe, expect, it, vi } from "vitest";
import type { Route } from "./lockfile.js";
import { openRoutesOf } from "./lockfile.js";
import { outsideMergeBases } from "./lockfile-text.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const SHORTER_MARKERS = 3;
const SHORT_MARKERS = 5;
const LONG_MARKERS = 9;
// A route whose line leaves the number of paths open.
const news: Route = {
  mode: "static",
  paths: "*",
  revalidate: undefined,
  route: "/news/[id]",
};

// The count of paths on each side of a conflict and in its merge base, and
// the routes that the conflict leaves open.
interface ConflictCase {
  readonly base: string;
  readonly name: string;
  readonly open: readonly Route[];
  readonly ours: string;
  readonly theirs: string;
}

// What `git merge-file --diff3 --marker-size=<size>` writes for a route whose
// merge base alone left its paths open.
const conflictWithMarkersOf = (size: number): string =>
  [
    HEADER,
    `${"<".repeat(size)} ours`,
    "/news/[id] static paths=2",
    `${"|".repeat(size)} base`,
    "/news/[id] static paths=*",
    "=".repeat(size),
    "/news/[id] static paths=3",
    `${">".repeat(size)} theirs`,
    "",
  ].join("\n");

describe(outsideMergeBases, () => {
  it("leaves out the lines from a merge base marker to the next side", () => {
    expect.hasAssertions();

    const lines = [
      "<<<<<<< HEAD",
      "ours",
      "||||||| merged common ancestors",
      "base",
      "base ends in =======",
      "=======",
      "theirs",
      ">>>>>>> feature",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<<<<<< HEAD",
      "ours",
      "=======",
      "theirs",
      ">>>>>>> feature",
    ]);
  });

  it("ends the merge base only at a separator as long as its marker", () => {
    expect.hasAssertions();

    const lines = ["||||| base", "/a static", "=======", "/b static", "====="];

    expect(outsideMergeBases(lines)).toStrictEqual(["====="]);
  });

  it("starts a merge base only at a line that starts with its marker", () => {
    expect.hasAssertions();

    const lines = ["/a|b static", "/c static"];

    expect(outsideMergeBases(lines)).toStrictEqual(lines);
  });
});

describe("openRoutesOf in a conflict that shows its merge base", () => {
  it.each<ConflictCase>([
    { base: "*", name: "no side", open: [], ours: "2", theirs: "3" },
    { base: "*", name: "the first side", open: [news], ours: "*", theirs: "3" },
    {
      base: "2",
      name: "the second side",
      open: [news],
      ours: "2",
      theirs: "*",
    },
  ])(
    "finds a star only where $name left it",
    ({ base, open, ours, theirs }) => {
      expect.hasAssertions();

      const text = [
        HEADER,
        "<<<<<<< HEAD",
        `/news/[id] static paths=${ours}`,
        "||||||| merged common ancestors",
        `/news/[id] static paths=${base}`,
        "=======",
        `/news/[id] static paths=${theirs}`,
        ">>>>>>> feature",
        "",
      ].join("\n");

      expect(openRoutesOf(text)).toStrictEqual(open);
    },
  );

  it.each([SHORTER_MARKERS, SHORT_MARKERS, LONG_MARKERS])(
    "leaves out a merge base marked with %i characters",
    (size) => {
      expect.hasAssertions();

      expect(openRoutesOf(conflictWithMarkersOf(size))).toStrictEqual([]);
    },
  );
});
