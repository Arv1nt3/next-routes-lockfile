import { argv, cwd, env } from "node:process";
import type { Adapter } from "./adapter/create-adapter.js";
import { createRequire } from "node:module";
import { loadAdapter } from "./adapter/create-adapter.js";

// Next.js imports this module and uses its default export as the adapter.
const loader = createRequire(import.meta.url);
const adapter: Adapter = await loadAdapter(env, {
  argv,
  cwd: cwd(),
  get loaded(): readonly string[] {
    return Object.keys(loader.cache);
  },
  main: loader.main?.filename,
  self: import.meta.filename,
});

export default adapter;
