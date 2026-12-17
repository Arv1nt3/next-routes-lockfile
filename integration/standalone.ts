import { breaksStandaloneBuilds, expectRun } from "./harness.ts";
import type { Run } from "./harness.ts";

// The part of a run that these tests compare.
interface Said {
  readonly code: unknown;
  /** Whether Next.js stopped on a file of its build that it cannot open. */
  readonly failedOnItsOwn: boolean;
  /** Whether the run named the failure of Next.js beside the failed build. */
  readonly namedFailure: boolean;
  readonly stdout: string;
}

// This app has `output: "standalone"`, so on the releases of Next.js that
// cannot build it with an adapter the command has to name that failure.
const FAILURE_OF_NEXT =
  "Next.js 16.3.0 to 16.3.4 have a failure of their own here.";
// What Next.js itself prints when it stops: the error of Node.js about the
// file in the build folder of the app that it cannot open. The text that
// names the failure quotes parts of it, but not this, so a build that fails
// for another reason does not pass for this one.
const MISSING_FILE =
  /Error: ENOENT: no such file or directory, open '[^\r\n]*[/\\]apps[/\\]web[/\\]\.next[/\\]next-server\.js\.nft\.json'/u;

const MATCHED: Said = {
  code: 0,
  failedOnItsOwn: false,
  namedFailure: false,
  stdout: "",
};
const NAMED: Said = {
  code: 2,
  failedOnItsOwn: true,
  namedFailure: true,
  stdout: "",
};

const expectedOf = (version: string, dir: string): Said =>
  breaksStandaloneBuilds(version)
    ? NAMED
    : {
        ...MATCHED,
        stdout: `✓ ${dir}/next-routes.lock matches this build (2 routes).\n`,
      };

const saidBy = (run: Run): Said => ({
  code: run.code,
  failedOnItsOwn: MISSING_FILE.test(run.stderr),
  namedFailure: run.stderr.includes(FAILURE_OF_NEXT),
  stdout: run.stdout,
});

const expectStandalone = (run: Run, version: string, dir: string): void => {
  expectRun(run, saidBy(run), expectedOf(version, dir));
};

export { expectStandalone, saidBy };
