import { BLOG_NOW, BLOG_WAS } from "../report/report.fixtures.js";
import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTarget } from "./commands.fixtures.js";
import { recordingOf } from "../build/project.fixtures.js";
import { renderJson } from "../report/render.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const OPENED = serializeLockfile([{ ...BLOG_WAS, paths: "*" }]);

describe("a route that stops reporting a path count", () => {
  it("keeps an open count at zero, drops it when dynamic, then records the returning number", async () => {
    expect.hasAssertions();

    const target = await makeTarget(OPENED);
    await update(target, recordingOf([{ ...BLOG_WAS, paths: 0 }]));
    const atZero = await fs.readFile(target.file, "utf8");
    await update(target, recordingOf([BLOG_NOW]));
    const dynamic = await fs.readFile(target.file, "utf8");
    await update(target, recordingOf([BLOG_WAS]));

    expect(atZero).toBe(OPENED);
    expect(dynamic).toBe(serializeLockfile([BLOG_NOW]));
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(
      serializeLockfile([BLOG_WAS]),
    );
  });

  it("includes the JSON prompt on drift only, even when an update reports the same changes", async () => {
    expect.hasAssertions();

    const target = await makeTarget(serializeLockfile([BLOG_WAS]));
    const recording = recordingOf([BLOG_NOW]);
    const checked: unknown = JSON.parse(
      renderJson(await check(target, recording)),
    );
    const written: unknown = JSON.parse(
      renderJson(
        await update(
          { ...target, subject: { ...target.subject, command: "update" } },
          recording,
        ),
      ),
    );
    const changed = [
      {
        now: "dynamic",
        route: BLOG_NOW.route,
        was: "isr revalidate=300 paths=2",
      },
    ];

    const prompt: unknown = expect.any(String);

    expect(checked).toMatchObject({
      changed,
      prompt,
      status: "drift",
    });
    expect(written).toMatchObject({ changed, status: "ok" });
    expect(written).not.toHaveProperty("prompt");
  });
});
