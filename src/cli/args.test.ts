import { USAGE, parseInvocation } from "./args.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

interface CommandLine {
  readonly argv: readonly string[];
}

interface BuildCommandLine extends CommandLine {
  readonly build: readonly string[];
}

interface RejectedCommandLine extends CommandLine {
  readonly problem: string;
}

describe(parseInvocation, () => {
  it.each(["check", "update"] as const)("reads the %s command", (command) => {
    expect.hasAssertions();

    expect(parseInvocation([command])).toStrictEqual({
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
      parseInvocation(["--json", "check", "--dir", "apps/web"]),
    ).toStrictEqual(expected);
    expect(
      parseInvocation(["check", "--dir=apps/web", "--json"]),
    ).toStrictEqual(expected);
  });

  it("keeps the last folder when --dir is given twice", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--dir", "one", "--dir", "two"]),
    ).toMatchObject({ dir: "two" });
  });

  it("takes everything after -- as the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["update", "--", "npm", "run", "build", "--", "--json"]),
    ).toStrictEqual({
      build: ["npm", "run", "build", "--", "--json"],
      command: "update",
      comment: false,
      dir: undefined,
      json: false,
      kind: "run",
    });
  });
});

describe("parseInvocation build command", () => {
  it.each<BuildCommandLine>([
    { argv: ["check", "npm", "run", "build"], build: ["npm", "run", "build"] },
    { argv: ["check", "now"], build: ["now"] },
    {
      argv: ["--json", "check", "--dir", "apps/web", "npm", "run", "build"],
      build: ["npm", "run", "build"],
    },
    {
      argv: ["check", "npm", "run", "build", "--", "--webpack"],
      build: ["npm", "run", "build", "--", "--webpack"],
    },
    {
      argv: ["check", "next", "build", "--json", "--dir", "x"],
      build: ["next", "build", "--json", "--dir", "x"],
    },
    { argv: ["check", "--", "--", "x"], build: ["--", "x"] },
    { argv: ["check", "--", "check"], build: ["check"] },
  ])("reads the build command of $argv", ({ argv, build }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toMatchObject({ build, kind: "run" });
  });

  it("reads its own options only in front of the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--dir", "apps/web", "npm", "test", "--json"]),
    ).toStrictEqual({
      build: ["npm", "test", "--json"],
      command: "check",
      comment: false,
      dir: "apps/web",
      json: false,
      kind: "run",
    });
  });

  it("takes a word in front of -- as the start of the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["update", "sh", "--", "-c", "npm run build"]),
    ).toMatchObject({ build: ["sh", "--", "-c", "npm run build"] });
  });
});

describe("parseInvocation --comment", () => {
  it("reads the request for a comment on the pull request", () => {
    expect.hasAssertions();

    expect(parseInvocation(["check", "--comment"])).toMatchObject({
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

    expect(parseInvocation(argv)).toStrictEqual({ kind: "help" });
  });

  it.each<CommandLine>([
    { argv: ["--version"] },
    { argv: ["-v"] },
    { argv: ["update", "-v"] },
  ])("asks for the version with $argv", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toStrictEqual({ kind: "version" });
  });

  it("does not look for help in the build command", () => {
    expect.hasAssertions();

    expect(parseInvocation(["check", "--", "next", "--help"])).toMatchObject({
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

    expect(parseInvocation(argv)).toStrictEqual({ kind: "invalid", problem });
  });

  it.each<CommandLine>([
    { argv: ["check", "--dir"] },
    { argv: ["check", "--dir="] },
    { argv: ["check", "--dir", "--json"] },
  ])("rejects $argv, which names no folder", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toStrictEqual({
      kind: "invalid",
      problem:
        "`--dir` needs the folder of the app, for example `--dir apps/web`.",
    });
  });

  it("reports a wrong option before it answers a request for help", () => {
    expect.hasAssertions();

    expect(parseInvocation(["--help", "--watch"])).toStrictEqual({
      kind: "invalid",
      problem: "Unknown option `--watch`.",
    });
  });
});

describe("parseInvocation empty build command", () => {
  it.each<CommandLine>([
    { argv: ["check", "--"] },
    { argv: ["check", "--", ""] },
    { argv: ["update", "--", "   "] },
    { argv: ["check", "--", "", "\t"] },
    { argv: ["check", ""] },
    { argv: ["check", "--json", "  ", ""] },
  ])("rejects $argv, whose build command is empty", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toStrictEqual({
      kind: "invalid",
      problem:
        "The build command is empty. Give it after `--`, for example `-- npm run build`, or leave it out to build with `next build`.",
    });
  });
});

describe("parseInvocation second command", () => {
  it.each<RejectedCommandLine>([
    {
      argv: ["check", "update"],
      problem:
        "`update` after `check` is a second command, and only one can run. If the build command is a program named `update`, put `--` in front of it (in PowerShell, `'--'`).",
    },
    {
      argv: ["--json", "update", "--dir", "web", "check", "--fast"],
      problem:
        "`check` after `update` is a second command, and only one can run. If the build command is a program named `check`, put `--` in front of it (in PowerShell, `'--'`).",
    },
  ])("rejects $argv", ({ argv, problem }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toStrictEqual({ kind: "invalid", problem });
  });

  it.each<BuildCommandLine>([
    { argv: ["check", "--", "update"], build: ["update"] },
    { argv: ["update", "--", "check", "x"], build: ["check", "x"] },
    { argv: ["check", "npm", "update"], build: ["npm", "update"] },
  ])("takes the build command of $argv as it is", ({ argv, build }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv)).toMatchObject({ build, kind: "run" });
  });
});

describe("usage text", () => {
  it.each([
    "check",
    "update",
    "--dir",
    "--json",
    "--comment",
    "--help",
    "--version",
  ])("explains %s", (word) => {
    expect.hasAssertions();

    expect(USAGE).toContain(word);
  });
});
