import {
  DRIFT_HEADLINE,
  DRIFT_REPORT,
  MATCH_REPORT,
} from "./report.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import {
  describeBug,
  describeUsageError,
  joinSections,
  plainly,
  renderJson,
  renderPrompt,
  renderText,
} from "./render.js";
import { driftReport, missingReport } from "./report.js";
import type { Paint } from "./render.js";
import { SUBJECT } from "../build/project.fixtures.js";
import { routeOf } from "../core/classify.fixtures.js";

vi.setConfig({ testTimeout: 1000 });

const ONCE = 1;

// Shows which meaning every painted part of the text was given.
const marking: Paint = (text, tone) => `<${tone}>${text}</${tone}>`;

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

    expect(renderText(DRIFT_REPORT, plainly)).toBe(
      joinSections([
        `✗ ${DRIFT_HEADLINE}`,
        [
          "  ~ changed  /blog/[slug]  isr revalidate=300 paths=2 -> dynamic",
          "  + added    /pricing      static",
          "  - removed  /legacy       static",
        ].join("\n"),
        DRIFT_REPORT.detail,
        "  npx next-routes-lockfile update",
        DRIFT_REPORT.agentNote,
      ]),
    );
  });

  it("prints one line with a check mark for a build that matches", () => {
    expect.hasAssertions();

    expect(renderText(MATCH_REPORT, plainly)).toBe(
      "✓ next-routes.lock matches this build (2 routes).\n",
    );
  });

  it("lines up how routes render after a route whose letters are two columns wide", () => {
    expect.hasAssertions();

    const report = driftReport(
      SUBJECT,
      {
        added: [routeOf("/ブログ", "static"), routeOf("/blog", "dynamic")],
        changed: [],
        removed: [],
      },
      "",
    );

    expect(renderText(report, plainly)).toContain(
      "  + added    /ブログ  static\n  + added    /blog    dynamic\n",
    );
  });
});

describe("renderText of a large diff", () => {
  it("keeps a long outlier intact without padding every line to its width", () => {
    expect.hasAssertions();

    const columns = 64;
    const length = 2000;
    const long = `/${"z".repeat(length)}`;
    const short = "/one";
    const report = driftReport(
      SUBJECT,
      {
        added: [routeOf(short, "static"), routeOf(long, "static")],
        changed: [],
        removed: [],
      },
      "",
    );

    expect(renderText(report, plainly)).toContain(
      `${short.padEnd(columns)}  static\n  + added    ${long}  static\n`,
    );
    expect(renderJson(report)).toContain(`${short.padEnd(columns)}  static`);
  });

  it("measures each route once", () => {
    expect.hasAssertions();

    const segment = vi.spyOn(Intl.Segmenter.prototype, "segment");
    const report = driftReport(
      SUBJECT,
      { added: [routeOf("/one", "static")], changed: [], removed: [] },
      "",
    );
    renderText(report, plainly);

    expect(segment).toHaveBeenCalledTimes(ONCE);

    segment.mockRestore();
  });
});

describe("renderText colours", () => {
  it("paints the headline, every kind of change and the command", () => {
    expect.hasAssertions();

    const text = renderText(DRIFT_REPORT, marking);

    expect(text).toContain(`<failure>✗ ${DRIFT_HEADLINE}</failure>\n`);
    expect(text).toContain("  <changed>~ changed</changed>  /blog/[slug]  isr");
    expect(text).toContain("  <added>+ added  </added>  /pricing      static");
    expect(text).toContain("  <removed>- removed</removed>  /legacy       st");
    expect(text).toContain("  <command>npx next-routes-lockfile update</");
  });

  it("paints what is meant for a coding agent as a note", () => {
    expect.hasAssertions();

    expect(renderText(DRIFT_REPORT, marking)).toContain(
      "\n\n<note>For a coding agent: do not run this",
    );
  });

  it("paints the headline of a lockfile that is missing as a failure", () => {
    expect.hasAssertions();

    expect(renderText(missingReport(SUBJECT), marking)).toContain(
      "<failure>✗ next-routes.lock does not exist yet.</failure>\n",
    );
  });

  it("paints the headline of a build that matches as a success", () => {
    expect.hasAssertions();

    expect(renderText(MATCH_REPORT, marking)).toBe(
      "<success>✓ next-routes.lock matches this build (2 routes).</success>\n",
    );
  });
});

describe(renderPrompt, () => {
  it("hands the whole report, without colours, to a coding agent", () => {
    expect.hasAssertions();

    expect(renderPrompt(DRIFT_REPORT)).toBe(
      `\`next-routes-lockfile check\` failed for this Next.js app. This is its report:\n\n${renderText(DRIFT_REPORT, plainly).trimEnd()}`,
    );
    expect(renderPrompt(DRIFT_REPORT)).toContain("undo it or ask.");
  });

  it("gives none for a report that asks nothing of an agent", () => {
    expect.hasAssertions();

    expect(renderPrompt(MATCH_REPORT)).toBeUndefined();
  });

  it("says in which folder of the repository the command ran", () => {
    expect.hasAssertions();

    expect(renderPrompt(DRIFT_REPORT, "apps/web")).toBe(
      `\`next-routes-lockfile check\` failed for this Next.js app. It ran in the folder \`apps/web\` of the repository: run the commands of the report there, where its paths start. This is its report:\n\n${renderText(DRIFT_REPORT, plainly).trimEnd()}`,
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
      prompt: renderPrompt(DRIFT_REPORT),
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

describe(describeUsageError, () => {
  it("says what is wrong with the command line and points at the help", () => {
    expect.hasAssertions();

    expect(
      describeUsageError(
        "Unknown option `--fast`.",
        "pnpm exec next-routes-lockfile",
        marking,
      ),
    ).toBe(
      "<failure>✗ Unknown option `--fast`.</failure>\nRun `pnpm exec next-routes-lockfile --help` to see how it is used.\n",
    );
  });
});

describe(describeBug, () => {
  it("shows the error and where to report it", () => {
    expect.hasAssertions();

    const text = describeBug(new Error("disk on fire"), marking);

    expect(text).toContain(
      "<failure>✗ next-routes-lockfile ran into an unexpected error.</failure>\n\nThis is a bug. Please report it at https://github.com/Arv1nt3/next-routes-lockfile/issues with the details of the error below, after you take out what is private, such as paths and settings of your app. Report a problem that touches security at https://github.com/Arv1nt3/next-routes-lockfile/security/advisories/new instead, where only the maintainers read it. The details of the error:\n\n    Error: disk on fire\n        at ",
    );
    expect(text).toMatch(/\S\n$/u);
  });
});
