import { describe, expect, it, vi } from "vitest";
import { parseLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const NEWER_HEADER = "# next-routes-lockfile format 2";
const NEWER_FORMAT = {
  kind: "format",
  reason:
    'unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1',
};
const SECOND_LINE = 2;
const THIRD_LINE = 3;
const FIFTH_LINE = 5;

describe("parseLockfile newer formats", () => {
  it("rejects a newer format and names the one it reads", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${NEWER_HEADER}\n/ static\n`)).toStrictEqual({
      ok: false,
      problem: { ...NEWER_FORMAT, line: 1 },
    });
  });

  it.each(["10", "123456789012345678901234567890"])(
    "takes the whole number %j for a newer format",
    (format) => {
      expect.hasAssertions();

      expect(
        parseLockfile(`# next-routes-lockfile format ${format}\n`),
      ).toMatchObject({ problem: { kind: "format", line: 1 } });
    },
  );
});

// No version wrote a format that is not a whole number, so upgrading cannot
// help: the header is a line to fix.
describe("parseLockfile formats that no version wrote", () => {
  it.each(["0", "01", "one", "v2", "2.1", "0x10", "Infinity", "1e999", "+2"])(
    "rejects the format %j without taking it for a newer one",
    (format) => {
      expect.hasAssertions();

      expect(
        parseLockfile(`# next-routes-lockfile format ${format}\n`),
      ).toStrictEqual({
        ok: false,
        problem: {
          kind: "content",
          line: 1,
          reason: `unsupported lockfile format "${format}"; this version of next-routes-lockfile reads format 1`,
        },
      });
    },
  );

  it("shows a control character of the header as an escape", () => {
    expect.hasAssertions();

    expect(
      parseLockfile("# next-routes-lockfile format 1\thidden\n"),
    ).toMatchObject({
      problem: {
        reason: String.raw`unsupported lockfile format "1\thidden"; this version of next-routes-lockfile reads format 1`,
      },
    });
  });

  it("takes such a header below the first line for no newer format", () => {
    expect.hasAssertions();

    const text = ["<<<<<<< HEAD", "=======", `${HEADER}.1`];

    expect(parseLockfile(text.join("\n"))).toMatchObject({
      problem: { kind: "content", line: 1 },
    });
  });
});

describe("parseLockfile newer formats below the first line", () => {
  it("finds the header of a newer format below the marker of a merge conflict", () => {
    expect.hasAssertions();

    const text = ["<<<<<<< HEAD", "=======", NEWER_HEADER, "/ static", ""];

    expect(parseLockfile(text.join("\n"))).toStrictEqual({
      ok: false,
      problem: { ...NEWER_FORMAT, line: THIRD_LINE },
    });
  });

  it("finds it below a blank line", () => {
    expect.hasAssertions();

    expect(parseLockfile(`\n${NEWER_HEADER}\n/ static\n`)).toStrictEqual({
      ok: false,
      problem: { ...NEWER_FORMAT, line: SECOND_LINE },
    });
  });

  it("finds it on one side of a conflict between two formats", () => {
    expect.hasAssertions();

    const text = [
      "<<<<<<< HEAD",
      HEADER,
      "/ static",
      "=======",
      NEWER_HEADER,
      "/ dynamic",
      ">>>>>>> upgrade",
      "",
    ];

    expect(parseLockfile(text.join("\r\n"))).toStrictEqual({
      ok: false,
      problem: { ...NEWER_FORMAT, line: FIFTH_LINE },
    });
  });
});
