import { describe, expect, it, vi } from "vitest";
import type { PrerenderOutput } from "../core/build-result.js";
import { findEmptyShells } from "./shells.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// Writes the file of a shell and gives its path.
const writeShell = async (name: string, html: string): Promise<string> => {
  const file = path.join(await makeTempDir(), name);
  await fs.writeFile(file, html);
  return file;
};

// A prerender that leaves part of its page to the request.
const partialOf = (id: string, filePath?: string): PrerenderOutput => ({
  fallback: {
    initialRevalidate: false,
    postponedState: "state",
    ...(filePath === undefined ? {} : { filePath }),
  },
  id,
  parentOutputId: id,
});

describe(findEmptyShells, () => {
  it("finds the prerenders whose shell is an empty file", async () => {
    expect.hasAssertions();

    const [empty, full] = await Promise.all([
      writeShell("account.html", ""),
      writeShell("cart.html", "<!DOCTYPE html><html></html>"),
    ]);
    const prerenders = [
      partialOf("/account", empty),
      partialOf("/cart", full),
      partialOf("/shop/[id]", empty),
    ];

    await expect(findEmptyShells(prerenders)).resolves.toStrictEqual([
      "/account",
      "/shop/[id]",
    ]);
  });

  it("leaves a whole response alone, even an empty one", async () => {
    expect.hasAssertions();

    const filePath = await writeShell("empty.txt", "");
    const prerenders: PrerenderOutput[] = [
      {
        fallback: { filePath, initialRevalidate: false },
        id: "/empty.txt",
        parentOutputId: "/empty.txt",
      },
      { id: "/docs/[...parts]", parentOutputId: "/docs/[...parts]" },
    ];

    await expect(findEmptyShells(prerenders)).resolves.toStrictEqual([]);
  });

  it("leaves out a prerender that names no shell", async () => {
    expect.hasAssertions();

    await expect(
      findEmptyShells([partialOf("/nowhere")]),
    ).resolves.toStrictEqual([]);
  });

  it("fails for a shell that the build names and that cannot be looked at", async () => {
    expect.hasAssertions();

    const missing = path.join(await makeTempDir(), "gone.html");

    await expect(
      findEmptyShells([partialOf("/gone", missing)]),
    ).rejects.toThrow(missing);
  });
});

describe("findEmptyShells and the files it looks at", () => {
  it("looks only at the shells that the build names", async () => {
    expect.hasAssertions();

    const shell = await writeShell("cart.html", "<html></html>");
    const looked = vi.spyOn(fs, "stat");
    await findEmptyShells([
      partialOf("/cart", shell),
      partialOf("/nowhere"),
      { id: "/docs", parentOutputId: "/docs" },
    ]);

    expect(looked).toHaveBeenCalledExactlyOnceWith(shell);

    looked.mockRestore();
  });
});
