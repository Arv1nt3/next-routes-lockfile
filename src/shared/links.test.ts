import {
  ADAPTER_URL,
  ADVISORY_URL,
  ISSUES_URL,
  LIMITATIONS_URL,
} from "./links.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { proseOf } from "./markdown.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const HEADING_MARK = /^#{1,6} /u;

// GitHub links to a heading by its text in lower case, without punctuation
// and with a hyphen for each space.
const PUNCTUATION = /[^\w -]/gu;

const readRootFile = async (file: string): Promise<string> => {
  const text = await fs.readFile(
    path.resolve(import.meta.dirname, "../..", file),
    "utf8",
  );
  return text;
};

const anchorsOf = (markdown: string): string[] =>
  proseOf(markdown)
    .split("\n")
    .filter((line) => HEADING_MARK.test(line))
    .map(
      (line) =>
        `#${line.replace(HEADING_MARK, "").toLowerCase().replaceAll(PUNCTUATION, "").replaceAll(" ", "-")}`,
    );

describe("the links in messages", () => {
  it("ignores headings inside fenced examples", () => {
    expect.hasAssertions();

    const markdown =
      "~~~md\r\n# Hidden\r\n~~~\r\n## Visible\r\n```\r\n## Hidden too\r\n```";

    expect(anchorsOf(markdown)).toStrictEqual(["#visible"]);
  });

  it("send a defect to the issues that package.json names", async () => {
    expect.hasAssertions();

    const manifest: unknown = JSON.parse(await readRootFile("package.json"));

    expect(manifest).toMatchObject({ bugs: ISSUES_URL });
  });

  it("send a limitation to a heading of the README", async () => {
    expect.hasAssertions();

    const manifest: unknown = JSON.parse(await readRootFile("package.json"));
    const { hash } = new URL(LIMITATIONS_URL);

    expect(
      anchorsOf(await readRootFile("README.md")).filter(
        (anchor) => anchor === hash,
      ),
    ).toStrictEqual([hash]);
    expect(manifest).toMatchObject({
      homepage: LIMITATIONS_URL.replace(hash, "#readme"),
    });
  });

  it("send an adapter of the app to a heading of the README", async () => {
    expect.hasAssertions();

    const { hash } = new URL(ADAPTER_URL);

    expect(
      anchorsOf(await readRootFile("README.md")).filter(
        (anchor) => anchor === hash,
      ),
    ).toStrictEqual([hash]);
  });

  it("send a problem of security where the issue forms send it", async () => {
    expect.hasAssertions();

    await expect(
      readRootFile(".github/ISSUE_TEMPLATE/config.yml"),
    ).resolves.toContain(`url: ${ADVISORY_URL}\n`);
  });
});
