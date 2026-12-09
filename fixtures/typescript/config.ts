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
