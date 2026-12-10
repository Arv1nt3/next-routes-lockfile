import fs from "node:fs/promises";
import path from "node:path";

// Stands in for a deployment adapter. It changes the config and leaves a
// file behind, so a test can tell that both of its hooks still ran and which
// adapter path the config showed it at the end of the build.
const adapter = {
  modifyConfig(config) {
    return { ...config, poweredByHeader: false };
  },
  name: "fixture-adapter",
  async onBuildComplete({ config, distDir, outputs }) {
    const report = {
      adapterPath: config.adapterPath,
      pages: outputs.appPages.length,
      poweredByHeader: config.poweredByHeader,
    };
    await fs.writeFile(
      path.join(distDir, "fixture-adapter.json"),
      JSON.stringify(report),
    );
  },
};

export default adapter;
