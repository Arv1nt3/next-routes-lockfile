import type { Adapter } from "./adapter/create-adapter.js";
import { env } from "node:process";
import { loadAdapter } from "./adapter/create-adapter.js";

// Next.js imports this module and uses its default export as the adapter.
const adapter: Adapter = await loadAdapter(env);

export default adapter;
