import { fileURLToPath } from "node:url";
import { withRoutesLock } from "next-routes-lock";

const nextConfig = {
  adapterPath: fileURLToPath(new URL("adapter.mjs", import.meta.url)),
};

// The integration tests set FIXTURE_UNWRAPPED to show what a run reports when
// a config sets an adapter without the wrapper.
export default process.env.FIXTURE_UNWRAPPED === "1"
  ? nextConfig
  : withRoutesLock(nextConfig);
