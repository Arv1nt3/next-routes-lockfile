import { DRIFT_HEADLINE, DRIFT_REPORT } from "./report.fixtures.js";
import {
  ISSUES_URL,
  describeBug,
  joinSections,
  renderJson,
  renderText,
} from "./render.js";
import { describe, expect, it, vi } from "vitest";
import { SUBJECT } from "../build/project.fixtures.js";
import { matchReport } from "./report.js";

vi.setConfig({ testTimeout: 1000 });

const TWO_ROUTES = 2;
const MATCH_REPORT = matchReport(SUBJECT, TWO_ROUTES);

describe(joinSections, () => {
  it("puts a blank line between sections and a newline at the end", () => {
    expect.hasAssertions();

    expect(joinSections(["one", "two"])).toBe("one\n\ntwo\n");
  });

  it("leaves out sections that are missing or empty", () => {
    expect.hasAssertions();

    expect(joinSections(["one", undefined, "", "two"])).toBe("one\n\ntwo\n");
  });
});

describe(renderText, () => {
  it("prints what changed, why it matters and the command to accept it", () => {
    expect.hasAssertions();

    expect(renderText(DRIFT_REPORT)).toBe(
      joinSections([
        DRIFT_HEADLINE,
        [
          "  changed  /blog/[slug]: isr revalidate=300 paths=2 -> dynamic",
          "  added    /pricing: static",
          "  removed  /legacy: static",
        ].join("\n"),
        DRIFT_REPORT.detail,
        "  npx next-routes-lockfile update",
      ]),
    );
  });

  it("prints one line for a build that matches", () => {
    expect.hasAssertions();

    expect(renderText(MATCH_REPORT)).toBe(
      "next-routes.lock matches this build (2 routes).\n",
    );
  });
});

describe(renderJson, () => {
  it("gives every change with its rendering before and after", () => {
    expect.hasAssertions();

    const document: unknown = JSON.parse(renderJson(DRIFT_REPORT));

    expect(document).toStrictEqual({
      accept: "npx next-routes-lockfile update",
      added: [{ now: "static", route: "/pricing" }],
      changed: [
        {
          now: "dynamic",
          route: "/blog/[slug]",
          was: "isr revalidate=300 paths=2",
        },
      ],
      command: "check",
      detail: DRIFT_REPORT.detail,
      lockfile: "next-routes.lock",
      message: DRIFT_HEADLINE,
      removed: [{ route: "/legacy", was: "static" }],
      status: "drift",
      version: 1,
    });
  });

  it("leaves out what a report does not have", () => {
    expect.hasAssertions();

    const document: unknown = JSON.parse(renderJson(MATCH_REPORT));

    expect(document).toStrictEqual({
      added: [],
      changed: [],
      command: "check",
      lockfile: "next-routes.lock",
      message: "next-routes.lock matches this build (2 routes).",
      removed: [],
      status: "ok",
      version: 1,
    });
  });

  it("is indented and ends with a newline", () => {
    expect.hasAssertions();

    expect(renderJson(MATCH_REPORT)).toMatch(/^\{\n {2}"added": \[\],\n/u);
    expect(renderJson(MATCH_REPORT).endsWith("\n}\n")).toBe(true);
  });
});

describe(describeBug, () => {
  it("shows the error and where to report it", () => {
    expect.hasAssertions();

    const text = describeBug(new Error("disk on fire"));

    expect(text).toContain("unexpected error");
    expect(text).toContain(ISSUES_URL);
    expect(text).toContain("Error: disk on fire");
  });
});
