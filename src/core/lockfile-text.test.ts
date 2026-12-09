import { describe, expect, it, vi } from "vitest";
import { linesOf, outsideMergeBases } from "./lockfile-text.js";
import { openRoutesOf, parseLockfile, serializeLockfile } from "./lockfile.js";
import { Buffer } from "node:buffer";
import type { Route } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const BYTE_ORDER_MARK = "\uFEFF";
// An e with an acute accent in Latin-1: a byte that UTF-8 never has alone.
const LATIN1_E_ACUTE = 0xe9;
const NOT_UTF8 = {
  ok: false,
  problem: {
    kind: "encoding",
    line: 1,
    reason:
      "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8",
  },
};
const home: Route = {
  mode: "static",
  paths: undefined,
  revalidate: undefined,
  route: "/",
};
// A route whose line leaves the number of paths open.
const news: Route = {
  mode: "static",
  paths: "*",
  revalidate: undefined,
  route: "/news/[id]",
};

// What Node.js gives when it reads the bytes of text saved as UTF-16 as if
// they were UTF-8, as it reads a lockfile.
const readAsUtf8 = (text: string, encoding: "utf16le"): string =>
  Buffer.from(text, encoding).toString("utf8");

describe("parseLockfile byte order mark", () => {
  it("reads a UTF-8 file that starts with a byte order mark", () => {
    expect.hasAssertions();

    expect(
      parseLockfile(`${BYTE_ORDER_MARK}${HEADER}\r\n/ static\r\n`),
    ).toStrictEqual({ ok: true, routes: [home] });
  });

  it("keeps a byte order mark that does not start a line", () => {
    expect.hasAssertions();

    const line = `/a${BYTE_ORDER_MARK}b static`;

    expect(linesOf(line)).toStrictEqual([line]);
  });
});

describe("parseLockfile text that is not UTF-8", () => {
  it("rejects a UTF-16 file with a byte order mark", () => {
    expect.hasAssertions();

    const text = readAsUtf8(
      `${BYTE_ORDER_MARK}${HEADER}\r\n/ static\r\n`,
      "utf16le",
    );

    expect(parseLockfile(text)).toStrictEqual(NOT_UTF8);
  });

  it("rejects a UTF-16 file without a byte order mark", () => {
    expect.hasAssertions();

    expect(
      parseLockfile(readAsUtf8(`${HEADER}\n/ static\n`, "utf16le")),
    ).toStrictEqual(NOT_UTF8);
  });

  it("rejects a file that starts with bytes that are not UTF-8", () => {
    expect.hasAssertions();

    expect(parseLockfile(`\uFFFD${HEADER}\n/ static\n`)).toStrictEqual(
      NOT_UTF8,
    );
  });

  it("rejects a file with a byte that is not UTF-8 anywhere in it", () => {
    expect.hasAssertions();

    const text = Buffer.concat([
      Buffer.from(`${HEADER}\n/caf`),
      Buffer.from([LATIN1_E_ACUTE]),
      Buffer.from(" static\n"),
    ]).toString("utf8");

    expect(parseLockfile(text)).toStrictEqual(NOT_UTF8);
  });

  it("writes a route whose name holds that character so it reads back", () => {
    expect.hasAssertions();

    const route = { ...home, route: "/\uFFFD" };
    const text = serializeLockfile([route]);

    expect(text).toBe(`${HEADER}\n/%EF%BF%BD static\n`);
    expect(parseLockfile(text)).toStrictEqual({ ok: true, routes: [route] });
  });
});

describe("parseLockfile byte order marks inside a merge conflict", () => {
  it("finds the newer format of a side whose file started with a mark", () => {
    expect.hasAssertions();

    const text = `<<<<<<< HEAD\n${HEADER}\n/ static\n=======\n${BYTE_ORDER_MARK}# next-routes-lockfile format 2\n/ static\n>>>>>>> other\n`;

    expect(parseLockfile(text)).toStrictEqual({
      ok: false,
      problem: {
        kind: "format",
        line: 5,
        reason:
          'unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1',
      },
    });
  });
});

describe("parseLockfile line endings", () => {
  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
    ["a carriage return alone", "\r"],
  ])("reads lines that end in %s", (_name, end) => {
    expect.hasAssertions();

    const text = [HEADER, "/ static", "/news/[id] static paths=*", ""].join(
      end,
    );

    expect(parseLockfile(text)).toStrictEqual({
      ok: true,
      routes: [home, news],
    });
  });

  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
    ["a carriage return alone", "\r"],
  ])("counts lines that end in %s as an editor does", (_name, end) => {
    expect.hasAssertions();

    const text = [HEADER, "/ static", "/about cached", ""].join(end);

    expect(parseLockfile(text)).toMatchObject({ problem: { line: 3 } });
  });
});

describe("parseLockfile blanks at the end of a line", () => {
  it("reads each line without its spaces and tabs at the end", () => {
    expect.hasAssertions();

    const text = [
      `${HEADER} `,
      "/ static\t",
      "/news/[id] static paths=* \t",
      "",
    ];

    expect(parseLockfile(text.join("\n"))).toStrictEqual({
      ok: true,
      routes: [home, news],
    });
  });

  it("reads a line of blanks between two routes as an empty line", () => {
    expect.hasAssertions();

    const text = [HEADER, "/ static", " \t ", "/news/[id] static paths=*", ""];

    expect(parseLockfile(text.join("\n"))).toStrictEqual({
      ok: true,
      routes: [home, news],
    });
  });
});

describe("openRoutesOf on text that an editor changed", () => {
  it("finds a star with blanks after it, on lines that end in a carriage return", () => {
    expect.hasAssertions();

    const text = [HEADER, "/ static", "/news/[id] static paths=* ", ""].join(
      "\r",
    );

    expect(openRoutesOf(text)).toStrictEqual([news]);
  });
});

// The count of paths on each side of a conflict and in its merge base, and
// the routes that the conflict leaves open.
interface ConflictCase {
  readonly base: string;
  readonly name: string;
  readonly open: readonly Route[];
  readonly ours: string;
  readonly theirs: string;
}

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
});
