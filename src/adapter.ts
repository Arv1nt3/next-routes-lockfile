import { argv, cwd, env } from "node:process";
import type { Adapter } from "./adapter/create-adapter.js";
import { createRequire } from "node:module";
import { loadAdapter } from "./adapter/create-adapter.js";

// Next.js imports this module and uses its default export as the adapter.
const adapter: Adapter = await loadAdapter(env, {
  argv,
  cwd: cwd(),
  loaded: Object.keys(createRequire(import.meta.url).cache),
  self: import.meta.filename,
});

export default adapter;
