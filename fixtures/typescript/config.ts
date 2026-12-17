import type { NextConfig } from "next";
import { withRoutesLockfile } from "next-routes-lockfile";

// Each form in which a `next.config.ts` exports its config, typed as the
// documentation of Next.js types it, goes through the wrapper and keeps its
// type. A function that returns its config at once still does.

const config = { reactStrictMode: true } satisfies NextConfig;

export const object: NextConfig = withRoutesLockfile(config);

export const literal: NextConfig = withRoutesLockfile({
  adapterPath: "./adapter.mjs",
  reactStrictMode: true,
});

const configFor = (phase: string): NextConfig => ({
  ...config,
  distDir: phase,
});

export const factory: (phase: string) => NextConfig =
  withRoutesLockfile(configFor);

const asyncConfigFor = async (phase: string): Promise<NextConfig> =>
  configFor(phase);

export const asyncFactory: (phase: string) => Promise<NextConfig> =
  withRoutesLockfile(asyncConfigFor);

const thenableConfigFor = (phase: string): PromiseLike<NextConfig> =>
  asyncConfigFor(phase);

export const thenableFactory: (phase: string) => PromiseLike<NextConfig> =
  withRoutesLockfile(thenableConfigFor);

export const promised: Promise<NextConfig> = withRoutesLockfile(
  Promise.resolve(config),
).finally(() => undefined);

// A config that a plugin built from a class with private state, and with no
// adapter path to replace, keeps its class.
class StrictConfig {
  readonly #isStrict = true;

  isStrict(): boolean {
    return this.#isStrict;
  }
}

export const instance: StrictConfig = withRoutesLockfile(new StrictConfig());

// A function that gives its config at once in one phase and a promise of it
// in another.
const mixedConfigFor = (phase: string): NextConfig | Promise<NextConfig> =>
  phase === "later" ? asyncConfigFor(phase) : configFor(phase);

export const mixedFactory: (phase: string) => NextConfig | Promise<NextConfig> =
  withRoutesLockfile(mixedConfigFor);

// An adapter path typed as one literal takes any string once wrapped, also in
// the config that such a function promises: a run replaces it.
interface LiteralPath {
  readonly adapterPath: "./adapter.mjs";
}

const literalConfigFor = (
  phase: string,
): LiteralPath | Promise<LiteralPath> => {
  const config: LiteralPath = { adapterPath: "./adapter.mjs" };
  return phase === "later" ? Promise.resolve(config) : config;
};

const literalFactory = withRoutesLockfile(literalConfigFor);

type PromisedConfig = Extract<
  ReturnType<typeof literalFactory>,
  Promise<unknown>
>;

export const otherPath: Awaited<PromisedConfig>["adapterPath"] = "./other.mjs";

// A plugin can refer back to its own type. Only the two places where
// Next.js reads adapterPath can change.
interface Plugin {
  readonly adapterPath?: string;
  readonly experimental?: Plugin;
}

const plugin: Plugin = {};
export const recursive: Plugin = withRoutesLockfile(plugin);

interface Legacy {
  readonly experimental?: LiteralPath | { readonly typedEnv: true } | undefined;
}

const legacy: Legacy = { experimental: { adapterPath: "./adapter.mjs" } };
const widened = withRoutesLockfile(legacy);
type LegacyPath = Extract<typeof widened.experimental, { adapterPath: string }>;
export const oldPath: LegacyPath["adapterPath"] = "./other.mjs";
