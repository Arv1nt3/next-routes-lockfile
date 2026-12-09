import { describe, expect, it, vi } from "vitest";
import { parseInvocation } from "./args.js";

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

    expect(parseInvocation(argv, "linux")).toMatchObject({
      build,
      kind: "run",
    });
  });

  it("reads its own options only in front of the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(
        ["check", "--dir", "apps/web", "npm", "test", "--json"],
        "linux",
      ),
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
      parseInvocation(["update", "sh", "--", "-c", "npm run build"], "linux"),
    ).toMatchObject({ build: ["sh", "--", "-c", "npm run build"] });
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

    expect(parseInvocation(argv, "linux")).toStrictEqual({
      kind: "invalid",
      problem:
        "The build command is empty. Give it after `--`, for example `-- npm run build`, or leave it out to build with `next build`.",
    });
  });
});

describe("parseInvocation build command without a program", () => {
  it.each<CommandLine>([
    { argv: ["check", "--", "", "--webpack"] },
    { argv: ["update", "--", "  ", "build"] },
    { argv: ["check", "", "run", "build"] },
  ])("rejects $argv, whose first word is empty", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toStrictEqual({
      kind: "invalid",
      problem:
        "The build command starts with an empty word, so it names no program to run. A variable that is not set gives such a word. Give the program first, for example `-- npm run build`.",
    });
  });

  it("runs a build command whose later words are empty", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--", "npm", "", "run"], "linux"),
    ).toMatchObject({ build: ["npm", "", "run"], kind: "run" });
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

    expect(parseInvocation(argv, "linux")).toStrictEqual({
      kind: "invalid",
      problem,
    });
  });

  it.each<BuildCommandLine>([
    { argv: ["check", "--", "update"], build: ["update"] },
    { argv: ["update", "--", "check", "x"], build: ["check", "x"] },
    { argv: ["check", "npm", "update"], build: ["npm", "update"] },
  ])("takes the build command of $argv as it is", ({ argv, build }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "linux")).toMatchObject({
      build,
      kind: "run",
    });
  });
});

describe("parseInvocation line break in the build command", () => {
  it.each<CommandLine>([
    { argv: ["check", "--", "node", "-e", "one()\ntwo()"] },
    { argv: ["update", "echo one\r\necho two"] },
    { argv: ["check", "--", "node", "x.js", "\n"] },
  ])("refuses $argv on Windows, where cmd.exe cuts it", ({ argv }) => {
    expect.hasAssertions();

    expect(parseInvocation(argv, "win32")).toStrictEqual({
      kind: "invalid",
      problem:
        "The build command has a line break, which cmd.exe, where the build runs on Windows, cannot pass on. Put the command in a script, for example `build.cmd`, and give that as the build command.",
    });
  });

  it("keeps it on other systems, where sh passes it on", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(["check", "--", "node", "-e", "one()\ntwo()"], "linux"),
    ).toMatchObject({ build: ["node", "-e", "one()\ntwo()"], kind: "run" });
  });

  it("looks for it only in the build command", () => {
    expect.hasAssertions();

    expect(parseInvocation(["check", "--dir", "a\nb"], "win32")).toMatchObject({
      dir: "a\nb",
      kind: "run",
    });
  });
});

describe("parseInvocation after --", () => {
  it("takes everything after -- as the build command", () => {
    expect.hasAssertions();

    expect(
      parseInvocation(
        ["update", "--", "npm", "run", "build", "--", "--json"],
        "linux",
      ),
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
