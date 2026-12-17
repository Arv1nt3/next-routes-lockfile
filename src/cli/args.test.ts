import { USAGE, parseInvocation } from "./args.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

interface CommandLine {
  readonly argv: readonly string[];
}

interface RejectedCommandLine extends CommandLine {
  readonly problem: string;
}

describe(parseInvocation, () => {
  it.each(["check", "update"] as const)("reads the %s command", (command) => {
    expect.hasAssertions();

    expect(parseInvocation([command], "linux")).toStrictEqual({
      build: [],
      command,
      comment: false,
      dir: undefined,
      json: false,
      kind: "run",
    });
  });

  it("reads the options of a run in any position", () => {
    expect.hasAssertions();

    const expected = {
      build: [],
      command: "check",
      comment: false,
      dir: "apps/web",
      json: true,
      kind: "run",
    };

    expect(
      parseInvocation(["--json", "check", "--dir", "apps/web"], "linux"),
    ).toStrictEqual(expected);
    expect(
      parseInvocation(["check", "--dir=apps/web", "--json"], "linux"),
    ).toStrictEqual(expected);
  });

  it("keeps the last folder when --dir is given twice", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--dir", "one", "--dir", "two"], "linux"),
    ).toMatchObject({ dir: "two" });
  });

  it("takes a folder whose name starts with a hyphen after an equals sign", () => {
    expect.hasAssertions();

    expect(parseInvocation(["check", "--dir=-site"], "linux")).toMatchObject({
      dir: "-site",
      kind: "run",
    });
  });
});

describe("parseInvocation --comment", () => {
  it("reads the request for a comment on the pull request", () => {
    expect.hasAssertions();

    expect(parseInvocation(["check", "--comment"], "linux")).toMatchObject({
      command: "check",
      comment: true,
    });
  });
});

describe("parseInvocation help and version", () => {
  it.each<CommandLine>([
    { argv: ["--help"] },
    { argv: ["-h"] },
    { argv: ["check", "--help"] },
    { argv: ["-h", "--version"] },
  ])("asks for help with $argv", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toStrictEqual({ kind: "help" });
  });

  it.each<CommandLine>([
    { argv: ["--version"] },
    { argv: ["-v"] },
    { argv: ["update", "-v"] },
  ])("asks for the version with $argv", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toStrictEqual({ kind: "version" });
  });

  it("does not look for help in the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--", "next", "--help"], "linux"),
    ).toMatchObject({
      build: ["next", "--help"],
      kind: "run",
    });
  });
});

describe("parseInvocation problems", () => {
  it.each<RejectedCommandLine>([
    { argv: [], problem: "Expected a command: `check` or `update`." },
    {
      argv: ["build"],
      problem: "Unknown command `build`. Expected `check` or `update`.",
    },
    {
      argv: ["build", "now"],
      problem: "Unknown command `build`. Expected `check` or `update`.",
    },
    {
      argv: ["--", "check"],
      problem: "Expected a command: `check` or `update`.",
    },
    { argv: ["check", "--watch"], problem: "Unknown option `--watch`." },
    { argv: ["check", "-x"], problem: "Unknown option `-x`." },
    { argv: ["check", "-h=1"], problem: "Unknown option `-h=1`." },
    { argv: ["check", "-hx"], problem: "Unknown option `-hx`." },
    { argv: ["--json", "-vq", "check"], problem: "Unknown option `-vq`." },
    { argv: ["check", "--fast=yes"], problem: "Unknown option `--fast=yes`." },
    { argv: ["--json=yes", "check"], problem: "`--json` takes no value." },
    { argv: ["--help=1"], problem: "`--help` takes no value." },
  ])("rejects $argv", ({ argv, problem }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toStrictEqual({
      kind: "invalid",
      problem,
    });
  });

  it("reports a wrong option before it answers a request for help", () => {
    expect.hasAssertions();

    expect(parseInvocation(["--help", "--watch"], "linux")).toStrictEqual({
      kind: "invalid",
      problem: "Unknown option `--watch`.",
    });
  });
});

describe("parseInvocation --dir without a folder", () => {
  it.each<CommandLine>([
    { argv: ["check", "--dir"] },
    { argv: ["check", "--dir="] },
  ])("rejects $argv, which names no folder", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toStrictEqual({
      kind: "invalid",
      problem:
        "`--dir` needs the folder of the app, for example `--dir apps/web`.",
    });
  });

  it.each<CommandLine>([
    { argv: ["check", "--dir", "--json"] },
    { argv: ["check", "--dir", "-site"] },
  ])(
    "rejects $argv, and says how to name a folder like an option",
    ({ argv }) => {
      expect.hasAssertions();

      expect(parseInvocation(argv, "linux")).toStrictEqual({
        kind: "invalid",
        problem:
          "`--dir` needs the folder of the app, for example `--dir apps/web`. A folder whose name starts with `-` goes after `=`, as in `--dir=-site`.",
      });
    },
  );
});

describe("usage text", () => {
  it("explains the preferred comment token, fallback and what reaches the build", () => {
    expect.hasAssertions();

    expect(USAGE).toContain("NEXT_ROUTES_LOCKFILE_TOKEN");
    expect(USAGE).toContain("GITHUB_TOKEN");
    expect(USAGE).toContain("hidden from the build");
  });

  it("displays unknown names on one line even with backticks or controls", () => {
    expect.hasAssertions();

    expect(parseInvocation(["bad\nname"], "linux")).toMatchObject({
      problem: 'Unknown command `"bad\\nname"`. Expected `check` or `update`.',
    });
    expect(parseInvocation(["check", "--a`b"], "linux")).toMatchObject({
      problem: "Unknown option ``--a`b``.",
    });
    expect(parseInvocation(["check", "--a\u{200B}b"], "linux")).toMatchObject({
      problem: 'Unknown option `"--a\\u200bb"`.',
    });
  });

  it.each([
    "check",
    "update",
    "--dir",
    "--json",
    "--comment",
    "--help",
    "--version",
  ])("names %s", (word) => {
    expect.hasAssertions();

    expect(USAGE).toContain(word);
  });
});
