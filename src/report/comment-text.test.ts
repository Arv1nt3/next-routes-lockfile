import { commentOf, markerOf } from "./comment-text.js";
import { describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import { DRIFT_REPORT } from "./report.fixtures.js";
import { createHash } from "node:crypto";

vi.setConfig({ testTimeout: 1000 });

const LOCKFILE = "/next-routes.lock";
// The longest path that the mark holds as it is.
const LONGEST_KEY = 1024;
// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;
const FOLDERS = 40;
const FOLDER_LENGTH = 200;
const ONE_MORE = 1;

const digestOf = (file: string): string =>
  `<!-- next-routes-lockfile sha256-${createHash("sha256").update(file).digest("hex")} -->`;

// A path that is this long in a URI.
const pathOfLength = (length: number): string =>
  `${"a".repeat(length - LOCKFILE.length)}${LOCKFILE}`;

describe(markerOf, () => {
  it("names the lockfile by its path, written as in a URI", () => {
    expect.hasAssertions();

    expect(markerOf("apps/my web/next-routes.lock")).toBe(
      "<!-- next-routes-lockfile apps/my%20web/next-routes.lock -->",
    );
  });

  it("names by its path a lockfile whose path is as long as a mark holds", () => {
    expect.hasAssertions();

    const file = pathOfLength(LONGEST_KEY);

    expect(markerOf(file)).toBe(`<!-- next-routes-lockfile ${file} -->`);
  });

  it.each([
    pathOfLength(LONGEST_KEY + ONE_MORE),
    `a\u{D800}b${LOCKFILE}`,
    `${"\u{4E2D}".repeat(FOLDER_LENGTH)}${LOCKFILE}`,
  ])("names by a digest a lockfile whose path the mark cannot hold", (file) => {
    expect.hasAssertions();

    expect(markerOf(file)).toBe(digestOf(file));
  });
});

describe(commentOf, () => {
  // Forty folders, each named with two hundred Chinese characters.
  it("keeps the comment of a lockfile deep in long folders within the size GitHub takes", () => {
    expect.hasAssertions();

    const folder = Array.from({ length: FOLDERS }, () =>
      "\u{4E2D}".repeat(FOLDER_LENGTH),
    ).join("/");
    const file = `${folder}${LOCKFILE}`;
    const comment = commentOf(DRIFT_REPORT, { file, folder });

    expect(
      comment.startsWith(`${digestOf(file)}\n### next-routes-lockfile`),
    ).toBe(true);
    expect(Buffer.byteLength(comment)).toBeLessThanOrEqual(COMMENT_ROOM);
  });
});
