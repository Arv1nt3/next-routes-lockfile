export type {
  LockfileProblem,
  LockfileProblemKind,
  ParsedLockfile,
  PathCount,
  Revalidate,
  Route,
  RouteMode,
} from "./core/lockfile.js";
export type { RouteChange, RouteDiff } from "./core/diff.js";
export { parseLockfile, serializeLockfile } from "./core/lockfile.js";
export type { AdapterConfig } from "./adapter/with-routes-lockfile.js";
export { diffRoutes } from "./core/diff.js";
export { withRoutesLockfile } from "./adapter/with-routes-lockfile.js";
