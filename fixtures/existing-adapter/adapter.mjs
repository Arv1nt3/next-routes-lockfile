import fs from "node:fs/promises";
import path from "node:path";

// Stands in for a deployment adapter. It changes the config and leaves a
// file behind, so a test can tell that both of its hooks still ran.
const adapter = {
  modifyConfig(config) {
    return { ...config, poweredByHeader: false };
  },
  name: "fixture-adapter",
  async onBuildComplete({ config, distDir, outputs }) {
    const report = {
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
