import { cwd, env } from "node:process";
import type { Adapter } from "./adapter/create-adapter.js";
import { loadAdapter } from "./adapter/create-adapter.js";

// Next.js imports this module and uses its default export as the adapter.
const adapter: Adapter = await loadAdapter(env, {
  cwd: cwd(),
  self: import.meta.filename,
});

export default adapter;
