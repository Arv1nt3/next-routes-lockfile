import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

// Stands in for a deployment adapter. It changes the config and leaves a
// file behind, so a test can tell that both of its hooks still ran and which
// adapter path the config showed it at the end of the build.
const adapter = {
  async modifyConfig(config, { phase }) {
    if (process.env.FIXTURE_TRACE) {
      await fs.appendFile(
        process.env.FIXTURE_TRACE,
        `${JSON.stringify({ adapterPath: config.adapterPath, phase })}\n`,
      );
    }
    return { ...config, poweredByHeader: false };
  },
  name: "fixture-adapter",
  async onBuildComplete({ config, distDir, outputs }) {
    const report = {
      adapterPath: config.adapterPath,
      pages: outputs.appPages.map(({ pathname }) => pathname).toSorted(),
      poweredByHeader: config.poweredByHeader,
    };
    await fs.appendFile(
      path.join(distDir, "fixture-adapter.json"),
      `${JSON.stringify(report)}\n`,
    );
  },
};

export default adapter;
