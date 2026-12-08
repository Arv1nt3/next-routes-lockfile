import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

const adapterPath = fileURLToPath(new URL("adapter.mjs", import.meta.url));
const nextConfig = { adapterPath };

// Every way a next.config can set an adapter. The integration tests name one
// in FIXTURE_CONFIG: the forms that Next.js accepts, each wrapped, and the
// plain config, to show what a run reports without the wrapper.
const forms = {
  // Where the option was before Next.js made the Adapter API stable.
  experimental: () => withRoutesLockfile({ experimental: { adapterPath } }),
  function: () => withRoutesLockfile(async () => nextConfig),
  object: () => withRoutesLockfile(nextConfig),
  promise: () => withRoutesLockfile(Promise.resolve(nextConfig)),
  unwrapped: () => nextConfig,
};

export default forms[process.env.FIXTURE_CONFIG ?? "object"]();
