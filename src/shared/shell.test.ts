import {
  cannotPassOn,
  commandLineOf,
  commandTextOf,
  quoteWord,
} from "./shell.js";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 1000 });

interface Quoted {
  readonly quoted: string;
  readonly word: string;
}

interface Line {
  readonly line: string;
  readonly words: readonly string[];
}

describe(quoteWord, () => {
  it.each(["npm", "--dir=apps/web", "@scope/pkg@1.2.3", "a+b,c:d%e_f-g"])(
    "leaves %s as it is",
    (word) => {
      expect.hasAssertions();
      expect(quoteWord(word)).toBe(word);
    },
  );

  it.each<Quoted>([
    { quoted: "'my app'", word: "my app" },
    {
      quoted: "'cd apps/web && npm run build'",
      word: "cd apps/web && npm run build",
    },
    { quoted: "'$HOME'", word: "$HOME" },
    { quoted: String.raw`'apps\web'`, word: String.raw`apps\web` },
    { quoted: "''", word: "" },
    { quoted: String.raw`'it'\''s'\'''`, word: "it's'" },
  ])("writes $word as $quoted", ({ quoted, word }) => {
    expect.hasAssertions();
    expect(quoteWord(word)).toBe(quoted);
  });
});

describe(commandLineOf, () => {
  it.each(["linux", "darwin", "win32"])(
    "keeps a single word as the shell line it is on %s",
    (platform) => {
      expect.hasAssertions();
      expect(commandLineOf(["cd apps/web && npm run build"], platform)).toBe(
        "cd apps/web && npm run build",
      );
    },
  );

  it.each<Line>([
    { line: "npm run build", words: ["npm", "run", "build"] },
    {
      line: "sh -c 'cd apps/web && npm run build'",
      words: ["sh", "-c", "cd apps/web && npm run build"],
    },
    {
      line: "pnpm --filter 'my app' build",
      words: ["pnpm", "--filter", "my app", "build"],
    },
  ])("writes $words for sh as $line", ({ line, words }) => {
    expect.hasAssertions();
    expect(commandLineOf(words, "linux")).toBe(line);
  });
});

describe("commandLineOf on Windows", () => {
  it.each<Line>([
    { line: "npm run build", words: ["npm", "run", "build"] },
    {
      line: String.raw`node scripts\build.js C:/apps`,
      words: ["node", String.raw`scripts\build.js`, "C:/apps"],
    },
    {
      line: 'pnpm --filter ^"my app^" build',
      words: ["pnpm", "--filter", "my app", "build"],
    },
    {
      line: 'npm run build ^"--mode=fast^" ^"a,b^" ^"100^%^"',
      words: ["npm", "run", "build", "--mode=fast", "a,b", "100%"],
    },
    { line: 'echo ^"^"', words: ["echo", ""] },
  ])("writes $words for cmd.exe as $line", ({ line, words }) => {
    expect.hasAssertions();
    expect(commandLineOf(words, "win32")).toBe(line);
  });

  it.each<Line>([
    { line: String.raw`echo ^"say \^"hi\^"^"`, words: ["echo", 'say "hi"'] },
    { line: String.raw`echo ^"a\\\^"b^"`, words: ["echo", String.raw`a\"b`] },
    { line: String.raw`echo ^"my dir\\^"`, words: ["echo", "my dir\\"] },
    {
      line: String.raw`echo ^"C:\my dir\\\\^"`,
      words: ["echo", String.raw`C:\my dir\\`],
    },
    { line: String.raw`echo ^"a b\\\\\\^"`, words: ["echo", "a b\\\\\\"] },
    {
      line: String.raw`echo ^"my\dir x^"`,
      words: ["echo", String.raw`my\dir x`],
    },
  ])(
    "escapes quotes and the backslashes in front of them in $words",
    (written) => {
      expect.hasAssertions();
      expect(commandLineOf(written.words, "win32")).toBe(written.line);
    },
  );
});

describe("commandLineOf for cmd.exe", () => {
  it("puts a ^ in front of everything that cmd.exe acts on", () => {
    expect.hasAssertions();
    expect(commandLineOf(["echo", '!"%&()<>^|'], "win32")).toBe(
      String.raw`echo ^"^!\^"^%^&^(^)^<^>^^^|^"`,
    );
  });

  it("holds a program with a space in its path together with real quotes", () => {
    expect.hasAssertions();

    const program = String.raw`C:\Program Files\nodejs\node.exe`;

    expect(commandLineOf([program, "build.js", "a&b"], "win32")).toBe(
      String.raw`"C:\Program Files\nodejs\node.exe" build.js ^"a^&b^"`,
    );
  });
});

describe(commandTextOf, () => {
  it("writes a command the way it is typed in a POSIX shell", () => {
    expect.hasAssertions();
    expect(commandTextOf(["pnpm", "--filter", "my app", "build"])).toBe(
      "pnpm --filter 'my app' build",
    );
  });

  it("keeps a single word as the shell line it is", () => {
    expect.hasAssertions();
    expect(commandTextOf(["cd apps/web && npm run build"])).toBe(
      "cd apps/web && npm run build",
    );
  });
});

describe(cannotPassOn, () => {
  it.each(["one\ntwo", "one\r\ntwo", "\r", "\n"])(
    "finds the line break in %j, which cmd.exe cannot pass on",
    (word) => {
      expect.hasAssertions();
      expect(cannotPassOn(word, "win32")).toBe(true);
    },
  );

  it.each(["one two", "a&b", '"quoted"', ""])(
    "finds nothing in %j on Windows",
    (word) => {
      expect.hasAssertions();
      expect(cannotPassOn(word, "win32")).toBe(false);
    },
  );

  it("finds nothing in a line break for sh", () => {
    expect.hasAssertions();
    expect(cannotPassOn("one\ntwo", "linux")).toBe(false);
  });
});
