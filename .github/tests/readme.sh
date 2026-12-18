#!/usr/bin/env bash
# Run from the checkout root after npm ci. Remote badges need no network access.
set -eo pipefail
node --input-type=module <<'NODE'
import { lstat, readFile, realpath } from "node:fs/promises";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { parsers } from "prettier/plugins/markdown";
import { promisify } from "node:util";
import { resolve } from "node:path";

// Use the image decoder installed with the pinned Next.js build on Linux.
const sharp = createRequire(import.meta.resolve("next/package.json"))("sharp");
const GIF_TRAILER = 0x3b;
const ONE = 1;

function* images(node) {
  if (node.type === "image" && /\.gif(?:[?#]|$)/iu.test(node.url)) yield node;
  for (const child of node.children ?? []) yield* images(child);
}

async function demos(markdown) {
  const found = [...images(await parsers.markdown.parse(markdown, {}))];
  assert.ok(found.length, "Restore the inline README demo with descriptive alt text.");
  for (const { alt, url } of found) {
    assert.ok(alt?.trim(), "Describe the demo in the README image alt text.");
    assert.match(url, /^docs\/(?:[\w-]+\/)*[\w.-]+\.gif$/u, "Use a local GIF path under docs/.");
  }
  return found.map(image => image.url);
}

async function trackedFile(file) {
  await promisify(execFile)("git", ["ls-files", "--error-unmatch", "--", file]);
  assert.equal(await realpath(file), resolve(file), "Use a direct path without symlinks.");
  assert.ok((await lstat(file)).isFile(), "Expected a regular file.");
  return readFile(file);
}

async function decode(bytes) {
  // Sharp can accept a partial animation that ends without the GIF trailer.
  assert.equal(bytes.at(-ONE), GIF_TRAILER, "Incomplete GIF. Export the animation again.");
  const image = sharp(bytes, { animated: true, failOn: "warning" });
  const { format, pages } = await image.metadata();
  assert.equal(format, "gif");
  assert.ok(pages > ONE, "The README demo must contain multiple frames.");
  // Force a decode of every frame without retaining the full raw animation.
  const { info } = await image.resize(ONE, ONE, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.pages, pages);
}

await assert.rejects(demos("`![demo](docs/demo.gif)`"), /Restore the inline/u);
await assert.rejects(demos("![ ](docs/demo.gif)"), /alt text/u);
await assert.rejects(demos("![demo](docs/../demo.gif)"), /local GIF path/u);
await assert.rejects(demos("![demo](https://example.org/demo.gif)"), /local GIF path/u);
for (const path of await demos((await trackedFile("README.md")).toString("utf8"))) {
  const bytes = await trackedFile(path);
  await assert.rejects(decode(bytes.subarray(0, -ONE)), /Incomplete GIF/u);
  await decode(bytes);
  console.log("Decoded README animation", path);
}
NODE
