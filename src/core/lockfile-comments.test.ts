import { describe, expect, it, vi } from "vitest";
import { openRoutesOf } from "./lockfile-lines.js";
import { parseLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const NO_COMMENTS =
  "a lockfile keeps no comments, since update writes every line of it from the build";

describe("parseLockfile comments", () => {
  it("rejects a comment below the header, on its line", () => {
    expect.hasAssertions();

    const text = [
      HEADER,
      "/ static",
      "/about static",
      "# the blog has as many paths as posts",
      "/blog/[slug] static paths=*",
      "",
    ].join("\n");

    expect(parseLockfile(text)).toStrictEqual({
      ok: false,
      problem: { kind: "content", line: 4, reason: NO_COMMENTS },
    });
  });

  it("rejects a second header as a comment", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n${HEADER}\n/ static\n`)).toStrictEqual({
      ok: false,
      problem: { kind: "content", line: 2, reason: NO_COMMENTS },
    });
  });

  it("rejects a comment that follows blank lines, on its line", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n\n\n#\n`)).toStrictEqual({
      ok: false,
      problem: { kind: "content", line: 4, reason: NO_COMMENTS },
    });
  });
});

describe("openRoutesOf in a file with comments", () => {
  it("still finds every route whose number of paths is left open", () => {
    expect.hasAssertions();

    const text = [
      HEADER,
      "# paths come from the CMS",
      "/blog/[slug] static paths=*",
      "/shop/[id] static paths=3",
      "# and these from the database",
      "/news/[id] static paths=*",
      "",
    ].join("\n");

    expect(openRoutesOf(text).map(({ route }) => route)).toStrictEqual([
      "/blog/[slug]",
      "/news/[id]",
    ]);
  });
});
