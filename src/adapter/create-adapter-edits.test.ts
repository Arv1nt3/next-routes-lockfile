import { OWN_PATH, modifyThrough } from "./handoff.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { moduleOf, wrapProject } from "./wrapped-project.fixtures.js";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const NEXT = "./second.mjs";
const INVALID_TARGET =
  "modifyConfig returned a non-string adapterPath. The build cannot load that adapter. Return a module name or remove the field. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.";

describe("configuration changes by a project modifier", () => {
  it("refuses a truthy non-string completion target instead of skipping completion", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(
      moduleOf("export default {modifyConfig(){return {adapterPath:{}}}};"),
    );
    const config = { adapterPath: OWN_PATH };

    await expect(modifyThrough(adapter, config)).rejects.toThrow(
      new TypeError(INVALID_TARGET),
    );
    expect(config.adapterPath).toBe(OWN_PATH);
  });

  it("preserves the legacy and modern handoff together", async () => {
    expect.hasAssertions();

    const source = `export default {modifyConfig(config){config.adapterPath=config.experimental.adapterPath="${NEXT}";return config;}};`;
    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(source),
    );
    await fs.writeFile(
      path.join(projectDir, NEXT),
      "export default {onBuildComplete({config}){config.seen=[config.adapterPath,config.experimental.adapterPath]}};",
    );
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
    };
    await modifyThrough(adapter, config);
    await adapter.onBuildComplete({ ...context, config });

    expect(Reflect.get(config, "seen")).toStrictEqual([NEXT, NEXT]);
  });

  it("leaves an accessor that supplied a mutable legacy config alone", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(
      moduleOf("export default {modifyConfig(config){return config;}};"),
    );
    const experimental = { adapterPath: OWN_PATH };
    const config = {
      adapterPath: OWN_PATH,
      get experimental(): object {
        return experimental;
      },
    };

    await modifyThrough(adapter, config);

    expect(
      Reflect.getOwnPropertyDescriptor(config, "experimental")?.get,
    ).toBeTypeOf("function");
    expect(experimental.adapterPath).toBe(OWN_PATH);
  });
});
