import { describe, expect, it, onTestFinished, vi } from "vitest";
import { git, makeRepository, startGit } from "./repository.fixtures.ts";
import { once } from "node:events";

vi.setConfig({ testTimeout: 20_000 });

const PIPE_OVERFLOW = 8_388_608;

describe("a test ending with Git still running", () => {
  it("stops and joins the writer before removing its repository", async () => {
    expect.hasAssertions();

    const { root } = await makeRepository([]);
    // Register the observer before the writer so it runs after its cleanup.
    const started = Promise.withResolvers<ReturnType<typeof startGit>>();
    let ended = false;
    onTestFinished(async () => {
      const { child, exit } = await started.promise;
      const alreadyClosed = ended;
      child.stdin.end();
      await exit;

      expect(alreadyClosed).toBe(true);
    });
    // Keep stdin open so the real Git writer is still waiting at teardown.
    const writer = startGit(root, ["hash-object", "-w", "--stdin"]);
    started.resolve(writer);
    writer.child.once("close", () => {
      ended = true;
    });
    await once(writer.child, "spawn");

    expect(ended).toBe(false);
  });
});

describe(git, () => {
  it("distinguishes no input from a blob on standard input", async () => {
    expect.hasAssertions();

    const { root } = await makeRepository([]);
    const value = "file name\nwith two lines\n";
    const blob = await git(root, ["hash-object", "-w", "--stdin"], value);

    await expect(git(root, ["cat-file", "blob", blob.trim()])).resolves.toBe(
      value,
    );
    await expect(git(root, ["--version"])).resolves.toMatch(/^git version /u);
  });

  it("reports closed input even when Git exits successfully", async () => {
    expect.hasAssertions();

    // --version never reads stdin. The payload cannot fit in a pipe,
    // so the write cannot finish before Git closes its end of the pipe.
    const { root } = await makeRepository([]);

    await expect(
      git(root, ["--version"], "a".repeat(PIPE_OVERFLOW)),
    ).rejects.toThrow("Could not write to Git.");
  });

  it("includes the failed Git command and its diagnostic", async () => {
    expect.hasAssertions();

    const { root } = await makeRepository([]);

    await expect(git(root, ["cat-file", "blob", "absent"])).rejects.toThrow(
      /git cat-file blob absent failed: .+absent/u,
    );
  });
});
