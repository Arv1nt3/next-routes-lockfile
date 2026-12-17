import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Removes the previous distribution before compilation.
 * @param root - Absolute path to the project folder.
 */
const clean = async (root: string): Promise<void> => {
  assert.ok(
    path.isAbsolute(root),
    "Cleaning requires an absolute project path.",
  );
  await fs.rm(path.join(root, "dist"), {
    force: true,
    recursive: true,
  });
};

export { clean };
