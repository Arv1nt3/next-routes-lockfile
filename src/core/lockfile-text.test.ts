import { describe, expect, it, vi } from "vitest";
import { openRoutesOf, parseLockfile } from "./lockfile.js";
import { Buffer } from "node:buffer";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const BYTE_ORDER_MARK = "\uFEFF";
const NOT_UTF8 = {
  ok: false,
  problem: {
    line: 1,
    newerFormat: false,
    reason:
      "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8",
  },
};
const home = {
  mode: "static",
  paths: undefined,
  revalidate: undefined,
  route: "/",
};
// A route whose line leaves the number of paths open.
const news = {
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

  it("reads a route whose name holds that character after the start", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n/\uFFFD static\n`)).toStrictEqual({
      ok: true,
      routes: [{ ...home, route: "/\uFFFD" }],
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
