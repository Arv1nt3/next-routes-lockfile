import { describe, expect, it, vi } from "vitest";
import { parseLockfile, serializeLockfile } from "./lockfile.js";
import { Buffer } from "node:buffer";
import type { Route } from "./lockfile.js";
import { linesOf } from "./lockfile-text.js";
import { openRoutesOf } from "./lockfile-lines.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const BYTE_ORDER_MARK = "\uFEFF";
const HOLDS_NUL =
  "the line holds a NUL character, which no lockfile holds but a file in UTF-16 does; save the file as UTF-8 text without NUL characters";
const THIRD_LINE = 3;
const UTF16 = {
  ok: false,
  problem: { kind: "encoding", line: 1, reason: HOLDS_NUL },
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

describe("parseLockfile text with a NUL character", () => {
  it("rejects a UTF-16 file with a byte order mark", () => {
    expect.hasAssertions();

    const text = readAsUtf8(
      `${BYTE_ORDER_MARK}${HEADER}\r\n/ static\r\n`,
      "utf16le",
    );

    expect(parseLockfile(text)).toStrictEqual(UTF16);
  });

  it("rejects a UTF-16 file without a byte order mark", () => {
    expect.hasAssertions();

    expect(
      parseLockfile(readAsUtf8(`${HEADER}\n/ static\n`, "utf16le")),
    ).toStrictEqual(UTF16);
  });

  // Saving such a file as UTF-8 would keep the character, so the problem
  // names the line that holds it.
  it("names the line of a NUL character in UTF-8 text", () => {
    expect.hasAssertions();

    const text = `${HEADER}\r\n/ static\r\n/a\u0000b static\r\n`;

    expect(parseLockfile(text)).toStrictEqual({
      ok: false,
      problem: { kind: "encoding", line: THIRD_LINE, reason: HOLDS_NUL },
    });
  });

  // Only the bytes of a file tell whether it is UTF-8, so the text of one
  // may hold the replacement character as any other.
  it("reads back a route whose name holds the replacement character", () => {
    expect.hasAssertions();

    const route = { ...home, route: "/\uFFFD" };
    const text = serializeLockfile([route]);

    expect(text).toBe(`${HEADER}\n/\uFFFD static\n`);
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
