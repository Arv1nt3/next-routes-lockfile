import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

const nextConfig = {
  adapterPath: fileURLToPath(new URL("adapter.mjs", import.meta.url)),
};

// The integration tests set these variables: FIXTURE_UNWRAPPED to show what a
// run reports when a config sets an adapter without the wrapper, and
// FIXTURE_CONFIG_FUNCTION to export the config the other way Next.js accepts
// one, as a function that resolves to it.
const exported = () => {
  if (process.env.FIXTURE_UNWRAPPED === "1") {
    return nextConfig;
  }
  if (process.env.FIXTURE_CONFIG_FUNCTION === "1") {
    return withRoutesLockfile(async () => nextConfig);
  }
  return withRoutesLockfile(nextConfig);
};

export default exported();
