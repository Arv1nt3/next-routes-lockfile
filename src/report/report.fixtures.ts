import { driftReport, matchReport } from "./report.js";
import { routeOf, spanOf } from "../core/classify.fixtures.js";
import type { Report } from "./report.js";
import type { Route } from "../core/lockfile.js";
import type { RouteDiff } from "../core/diff.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { serializeLockfile } from "../core/lockfile.js";

// One drift that the report, render and GitHub tests all look at: a route
// that turned dynamic, a new route and a route that is gone.

const FIVE_MINUTES = 300;
const TWO_PATHS = 2;

const BLOG_WAS: Route = routeOf("/blog/[slug]", "isr", {
  paths: TWO_PATHS,
  revalidate: spanOf(FIVE_MINUTES),
});
const BLOG_NOW: Route = routeOf("/blog/[slug]", "dynamic");
const PRICING: Route = routeOf("/pricing", "static");
const LEGACY: Route = routeOf("/legacy", "static");

const DRIFT: RouteDiff = {
  added: [PRICING],
  changed: [{ now: BLOG_NOW, was: BLOG_WAS }],
  removed: [LEGACY],
};

const LOCKED_TEXT = `# next-routes-lockfile format 1
/blog/[slug] isr revalidate=300 paths=2
/legacy static
`;

const DRIFT_REPORT: Report = driftReport(SUBJECT, DRIFT, LOCKED_TEXT);

const DRIFT_HEADLINE =
  "next-routes.lock does not match this build: 3 routes differ.";

// Static routes named `/<kind>/0`, `/<kind>/1` and so on.
const routesOf = (kind: string, count: number): Route[] =>
  Array.from({ length: count }, (_route, index) =>
    routeOf(`/${kind}/${String(index)}`, "static"),
  );

// A drift of many routes that a build added, for what GitHub takes only up
// to a size.
const driftOfMany = (count: number): Report =>
  driftReport(
    SUBJECT,
    { added: routesOf("added", count), changed: [], removed: [] },
    "",
  );

// A drift of as many routes of each kind: routes that turned dynamic, routes
// that a build added and routes that are gone. The report looks up the line
// of every changed and removed route in the lockfile, which lists them all.
const mixedDriftOf = (count: number): Report => {
  const was = routesOf("changed", count);
  const removed = routesOf("removed", count);
  return driftReport(
    SUBJECT,
    {
      added: routesOf("added", count),
      changed: was.map((route) => ({
        now: { ...route, mode: "dynamic" },
        was: route,
      })),
      removed,
    },
    serializeLockfile([...was, ...removed]),
  );
};

// A build with two routes, both as the lockfile records them.
const MATCH_REPORT: Report = matchReport(SUBJECT, [BLOG_WAS, LEGACY].length);

export {
  BLOG_NOW,
  BLOG_WAS,
  DRIFT,
  DRIFT_HEADLINE,
  DRIFT_REPORT,
  LEGACY,
  LOCKED_TEXT,
  MATCH_REPORT,
  PRICING,
  driftOfMany,
  mixedDriftOf,
};
