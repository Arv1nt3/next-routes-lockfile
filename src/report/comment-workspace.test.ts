import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PULL_REQUEST } from "./pull-request.fixtures.js";
import { buildThatRecords } from "../build/project.fixtures.js";
import { commentOnPullRequest } from "./comment.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { publicPlaceOf } from "./repository-place.js";
import { recordSystem } from "../cli/system.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const checkout = async (workspace: string, dir: string): Promise<string> => {
  const folder = path.join(workspace, dir);
  await fs.mkdir(path.join(folder, ".git"), { recursive: true });
  return path.join(folder, "next-routes.lock");
};

const reports = async (): Promise<readonly string[]> => {
  const workspace = await makeTempDir();
  const app = recordSystem(workspace, buildThatRecords(), {
    ...PULL_REQUEST,
    GITHUB_WORKSPACE: workspace,
  });
  const first = await publicPlaceOf(
    await checkout(workspace, "first"),
    app.system,
  );
  const second = await publicPlaceOf(
    await checkout(workspace, "second"),
    app.system,
  );
  await commentOnPullRequest(DRIFT_REPORT, first, app.system);
  await commentOnPullRequest(DRIFT_REPORT, second, app.system);
  await commentOnPullRequest(MATCH_REPORT, first, app.system);
  return app.comments();
};

describe("separate checkouts in one workspace", () => {
  it("keeps their comment identities distinct and warns about outside commands", async () => {
    expect.hasAssertions();

    const [changed, other] = await reports();

    expect(changed).toContain(
      "<!-- next-routes-lockfile first/next-routes.lock -->",
    );
    expect(changed).toContain("matches this build");
    expect(other).toContain(
      "<!-- next-routes-lockfile second/next-routes.lock -->",
    );
    expect(other).toContain("outside the checkout");
    expect(other).not.toContain("folder `..` of the repository");
  });
});
