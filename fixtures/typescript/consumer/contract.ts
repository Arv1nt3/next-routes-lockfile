import {
  diffRoutes,
  parseLockfile,
  serializeLockfile,
  withRoutesLockfile,
} from "next-routes-lockfile";
import type {
  LockfileProblem,
  LockfileProblemKind,
  ParsedLockfile,
  PathCount,
  Revalidate,
  Route,
  RouteChange,
  RouteDiff,
  RouteMode,
} from "next-routes-lockfile";
import adapter from "next-routes-lockfile/adapter";

type Accept<Value extends true> = Value;
type Reject<Value extends false> = Value;
type Fits<Actual, Expected> = [Actual] extends [Expected] ? true : false;
type Same<Actual, Expected> =
  (<Item>() => Item extends Actual ? true : false) extends <
    Item,
  >() => Item extends Expected ? true : false
    ? true
    : false;

const MINIMUM = 60;
const MAXIMUM = 90;
const times: Revalidate = { max: MAXIMUM, min: MINIMUM };
const item: Route = {
  mode: "isr",
  paths: "*",
  revalidate: times,
  route: "/post/[slug]",
};
const lines = serializeLockfile([item]);
const parsed = parseLockfile(lines);
const comparison = diffRoutes(parsed.ok ? parsed.routes : [], [item]);
const changed = comparison.changed[0];
type ErrorCase = Extract<typeof parsed, { ok: false }>;
type ReadCase = Extract<typeof parsed, { ok: true }>;

export type PackageContract = [
  Accept<Same<RouteMode, "static" | "isr" | "ppr" | "dynamic">>,
  Accept<Same<PathCount, number | "*">>,
  Reject<Fits<"all", PathCount>>,
  Reject<Fits<{ mode: "static"; route: string }, Route>>,
  Accept<Same<Route["revalidate"], Revalidate | undefined>>,
  Accept<Same<Route["paths"], PathCount | undefined>>,
  Accept<Same<typeof lines, string>>,
  Accept<Same<typeof parsed, ParsedLockfile>>,
  Accept<Same<ReadCase["routes"], readonly Route[]>>,
  Accept<Same<ErrorCase["problem"], LockfileProblem>>,
  Accept<Same<LockfileProblem["kind"], LockfileProblemKind>>,
  Accept<
    Same<LockfileProblemKind, "conflict" | "content" | "encoding" | "format">
  >,
  Accept<Same<typeof comparison, RouteDiff>>,
  Accept<Same<typeof changed, RouteChange | undefined>>,
  Accept<Same<RouteChange["now"], Route>>,
  Accept<Same<RouteChange["was"], Route>>,
  Accept<Same<typeof adapter.name, string>>,
  Accept<Same<ReturnType<typeof adapter.onBuildComplete>, Promise<void>>>,
  Reject<Fits<[], Parameters<typeof adapter.onBuildComplete>>>,
  Reject<Fits<[string], Parameters<typeof adapter.onBuildComplete>>>,
];

interface Literal {
  readonly adapterPath: "./plugin.mjs";
}
interface Optional {
  readonly adapterPath?: "./plugin.mjs";
}
interface Legacy {
  readonly experimental?: Literal | { readonly typedEnv: true } | undefined;
}
interface Recursive {
  readonly adapterPath?: string;
  readonly experimental?: Recursive;
}
declare const optional: Optional;
declare const legacy: Legacy;
declare const recursive: Recursive;
declare const thenable: PromiseLike<Literal>;
declare const mixed: (phase: string) => Literal | Promise<Literal>;

const configured = withRoutesLockfile(optional);
const nested = withRoutesLockfile(legacy);
const plugin = withRoutesLockfile(recursive);
const result = withRoutesLockfile(mixed)("build");
const future = withRoutesLockfile(thenable);
type Options = NonNullable<typeof nested.experimental>;
type NestedPath = Extract<Options, { adapterPath: string }>;

export type ConfigurationContract = [
  Accept<Same<typeof plugin, Recursive>>,
  Accept<Same<typeof configured, { readonly adapterPath?: string }>>,
  Accept<Fits<{}, typeof configured>>,
  Reject<Fits<{ adapterPath: undefined }, typeof configured>>,
  Reject<Fits<{ adapterPath: boolean }, typeof configured>>,
  Accept<Fits<{ experimental: undefined }, typeof nested>>,
  Accept<Fits<{ experimental: { typedEnv: true } }, typeof nested>>,
  Reject<Fits<{ experimental: { typedEnv: false } }, typeof nested>>,
  Accept<Same<NestedPath["adapterPath"], string>>,
  Reject<Fits<NestedPath, Literal>>,
  Accept<Same<Awaited<typeof future>["adapterPath"], string>>,
  Accept<Same<Awaited<typeof result>["adapterPath"], string>>,
  Accept<
    Same<
      Extract<typeof result, Promise<unknown>>,
      Promise<{ readonly adapterPath: string }>
    >
  >,
];

// A literal adapter path cannot retain its old identity after replacement.
// A class with a path already typed as string keeps its private brand.
declare class Base {
  private readonly identity: boolean;
}
declare class LiteralClass extends Base {
  readonly adapterPath: "./plugin.mjs";
}
declare class WideClass extends Base {
  readonly adapterPath?: string;
}
declare const narrow: LiteralClass;
declare const wide: WideClass;
declare const indexed: { readonly [key: string]: "./plugin.mjs" };

const replaced = withRoutesLockfile(narrow);
const unchanged = withRoutesLockfile(wide);
const dictionary = withRoutesLockfile(indexed);

export type PluginContract = [
  Accept<Same<typeof replaced.adapterPath, string>>,
  Reject<Fits<typeof replaced, Base>>,
  Accept<Same<typeof unchanged, WideClass>>,
  Accept<Same<(typeof dictionary)[string], string>>,
  Reject<Fits<typeof dictionary, typeof indexed>>,
];

// Exercise callable metadata, overloads, and a generic factory that avoids
// literal path widening so that its argument and return type stay linked.
interface Factory {
  readonly platform: "test";
  (phase: "sync"): Literal;
  (phase: "async"): Promise<Literal>;
  (phase: "legacy"): Legacy;
}
declare const factory: Factory;
declare const generic: <Phase extends string>(
  phase: Phase,
) => { adapterPath: string; phase: Phase };
const decorated = withRoutesLockfile(factory);
const direct = decorated("sync");
const promised = decorated("async");
const old = decorated("legacy");
const specific = withRoutesLockfile(generic)("build");

export type FactoryContract = [
  Accept<Same<typeof decorated.platform, "test">>,
  Accept<Same<typeof direct.adapterPath, string>>,
  Reject<Fits<typeof direct, Literal>>,
  Accept<Same<typeof promised, Promise<{ readonly adapterPath: string }>>>,
  Accept<Same<typeof old, typeof nested>>,
  Accept<Same<typeof specific.phase, "build">>,
  Reject<Fits<typeof specific.phase, "serve">>,
];
