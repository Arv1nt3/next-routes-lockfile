import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

const adapterPath = fileURLToPath(new URL("adapter.mjs", import.meta.url));
const nextConfig = { adapterPath };

// A config that a plugin built from a class: its adapter path is a getter
// with no setter, and its method reads a private field, which only the object
// that the class made holds.
class PluginConfig {
  #strict = true;

  get adapterPath() {
    return adapterPath;
  }

  isStrict() {
    return this.#strict;
  }
}

// A plugin applied after the wrapper, which calls a method of the config.
const laterPlugin = (config) => ({
  adapterPath: config.adapterPath,
  reactStrictMode: config.isStrict(),
});

// The forms of a next.config that sets an adapter, each wrapped: an object,
// with the adapter at the top or under `experimental`, an instance of a class
// that a later plugin reads, a function, an async function and a promise.
// The integration tests choose one through FIXTURE_CONFIG.
// `unwrapped` is the plain config, to show what a run reports without the
// wrapper.
const forms = {
  async: () => withRoutesLockfile(async () => nextConfig),
  class: () => laterPlugin(withRoutesLockfile(new PluginConfig())),
  // Where the option was before Next.js made the Adapter API stable.
  experimental: () => withRoutesLockfile({ experimental: { adapterPath } }),
  function: () => withRoutesLockfile(() => nextConfig),
  object: () => withRoutesLockfile(nextConfig),
  promise: () => withRoutesLockfile(Promise.resolve(nextConfig)),
  unwrapped: () => nextConfig,
  // A preset the app creates but does not export must have no effect.
  unused: () => {
    const selected = withRoutesLockfile(nextConfig);
    withRoutesLockfile({ adapterPath: "./unused.mjs" });
    return selected;
  },
};

export default forms[process.env.FIXTURE_CONFIG ?? "object"]();
