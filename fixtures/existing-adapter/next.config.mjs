import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

const adapterPath = fileURLToPath(new URL("adapter.mjs", import.meta.url));
const nextConfig = { adapterPath };

// The forms of a next.config that sets an adapter, each wrapped: an object,
// with the adapter at the top or under `experimental`, a function, an async
// function and a promise. The integration tests name one in FIXTURE_CONFIG;
// `unwrapped` is the plain config, to show what a run reports without the
// wrapper.
const forms = {
  async: () => withRoutesLockfile(async () => nextConfig),
  // Where the option was before Next.js made the Adapter API stable.
  experimental: () => withRoutesLockfile({ experimental: { adapterPath } }),
  function: () => withRoutesLockfile(() => nextConfig),
  object: () => withRoutesLockfile(nextConfig),
  promise: () => withRoutesLockfile(Promise.resolve(nextConfig)),
  unwrapped: () => nextConfig,
};

export default forms[process.env.FIXTURE_CONFIG ?? "object"]();
