import { acceptCommandOf, rerunOf } from "./accept-command.js";
import { describe, expect, it, vi } from "vitest";
import type { RunRequest } from "./args.js";
import { VERSION } from "./version.js";
import { parseInvocation } from "./args.js";
import path from "node:path";

vi.setConfig({ testTimeout: 1000 });

const REQUEST: RunRequest = {
  build: [],
  command: "check",
  comment: false,
  dir: undefined,
  json: false,
  kind: "run",
};
const LINUX = { environment: {}, platform: "linux" };
const WINDOWS = { environment: {}, platform: "win32" };

interface Typed {
  readonly typed: string;
  readonly word: string;
}

describe("commands produced by the GitHub Action", () => {
  it("uses the verified version even when the checkout uses a different package manager", () => {
    expect.hasAssertions();

    const environment = {
      NEXT_ROUTES_LOCKFILE_ACTION: "registry",
      npm_config_user_agent: "pnpm/10.0.0",
    };

    expect(acceptCommandOf(REQUEST, { ...LINUX, environment })).toBe(
      `npx next-routes-lockfile@${VERSION} update`,
    );
  });

  it("uses the local binary for a checked archive rather than a registry version", () => {
    expect.hasAssertions();

    const environment = { NEXT_ROUTES_LOCKFILE_ACTION: "archive" };

    expect(acceptCommandOf(REQUEST, { ...WINDOWS, environment })).toBe(
      "./node_modules/.bin/next-routes-lockfile update",
    );
  });
});

describe(acceptCommandOf, () => {
  it("records the routes of the app in the current folder", () => {
    expect.hasAssertions();

    expect(acceptCommandOf(REQUEST, LINUX)).toBe(
      "npx next-routes-lockfile update",
    );
  });

  it("repeats the folder and the build command of the request", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["npm", "run", "build"],
      dir: "apps/web",
    };

    expect(acceptCommandOf(request, LINUX)).toBe(
      "npx next-routes-lockfile update --dir apps/web -- npm run build",
    );
  });

  it("uses the package manager that started the command", () => {
    expect.hasAssertions();

    const environment = {
      npm_config_user_agent: "pnpm/9.12.0 npm/? node/v22.11.0",
    };

    expect(acceptCommandOf(REQUEST, { environment, platform: "linux" })).toBe(
      "pnpm exec next-routes-lockfile update",
    );
  });

  it("quotes every word that a shell would not read as it is", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["cd apps/web && pnpm build"],
      dir: "my app",
    };

    expect(acceptCommandOf(request, LINUX)).toBe(
      "npx next-routes-lockfile update --dir 'my app' -- 'cd apps/web && pnpm build'",
    );
  });
});

describe("acceptCommandOf for a folder", () => {
  it("writes the folder with forward slashes", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, dir: path.join("apps", "web") };

    expect(acceptCommandOf(request, LINUX)).toBe(
      "npx next-routes-lockfile update --dir apps/web",
    );
  });

  it("writes a folder that starts with a dash after =, where the command line reads it", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, dir: "-site" };

    expect(acceptCommandOf(request, LINUX)).toBe(
      "npx next-routes-lockfile update --dir=-site",
    );
    expect(parseInvocation(["update", "--dir=-site"], "linux")).toMatchObject({
      dir: "-site",
      kind: "run",
    });
  });
});

describe("acceptCommandOf on Windows", () => {
  it("puts a word in double quotes that every shell of Windows reads alike", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: [
        "cd apps/web && npm run build",
        "it's",
        String.raw`scripts\build.js`,
        "a,b",
        "@scope/pkg",
        "",
      ],
      dir: "../sp ace/web",
    };

    expect(acceptCommandOf(request, WINDOWS)).toBe(
      String.raw`npx next-routes-lockfile update --dir "../sp ace/web" "--" "cd apps/web && npm run build" "it's" "scripts\build.js" "a,b" "@scope/pkg" ""`,
    );
  });

  it("leaves a word as it is that every shell reads as it is", () => {
    expect.hasAssertions();

    const request = {
      ...REQUEST,
      build: ["npm", "run", "build:prod", "-x"],
      dir: "apps/web",
    };

    expect(acceptCommandOf(request, WINDOWS)).toBe(
      'npx next-routes-lockfile update --dir apps/web "--" npm run build:prod -x',
    );
  });

  it("quotes every --, which PowerShell would take away", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, build: ["npm", "run", "build", "--", "---"] };

    expect(acceptCommandOf(request, WINDOWS)).toBe(
      'npx next-routes-lockfile update "--" npm run build "--" ---',
    );
  });
});

describe("acceptCommandOf on Windows, for words that double quotes change", () => {
  it.each<Typed>([
    { typed: "'$HOME'", word: "$HOME" },
    { typed: `'say "hi"'`, word: 'say "hi"' },
    { typed: "'a`b'", word: "a`b" },
    { typed: "'100%'", word: "100%" },
    { typed: "'50% off'", word: "50% off" },
    { typed: "'%PATH%'", word: "%PATH%" },
    { typed: "'wow!'", word: "wow!" },
    { typed: "'a^b'", word: "a^b" },
    { typed: "'it''s $5'", word: "it's $5" },
    { typed: String.raw`'my dir\'`, word: "my dir\\" },
    { typed: String.raw`'\\server\share'`, word: String.raw`\\server\share` },
  ])(
    "writes $word for PowerShell, as no quoting works in every shell",
    ({ typed, word }) => {
      expect.hasAssertions();

      const request = { ...REQUEST, build: ["node", word] };

      expect(acceptCommandOf(request, WINDOWS)).toBe(
        `npx next-routes-lockfile update "--" node ${typed}`,
      );
    },
  );
});

describe(rerunOf, () => {
  const APP = "D:/a b/app";
  const BUILD = [
    "node",
    `${APP}/node_modules/next/dist/bin/next`,
    "build",
    APP,
  ];

  it("writes the same command with the folder and build command given", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, build: ["npm", "run", "build"], dir: "web" };
    const environment = { npm_config_user_agent: "pnpm/10.0.0 node/v26.0.0" };

    expect(
      rerunOf(request, { environment, platform: "linux" })(APP, BUILD),
    ).toBe(
      `pnpm exec next-routes-lockfile check --dir 'D:/a b/app' -- node 'D:/a b/app/node_modules/next/dist/bin/next' build 'D:/a b/app'`,
    );
  });

  it("quotes the words as a shell of Windows reads them", () => {
    expect.hasAssertions();

    const request = { ...REQUEST, command: "update" as const };

    expect(rerunOf(request, WINDOWS)(APP, BUILD)).toBe(
      `npx next-routes-lockfile update --dir "D:/a b/app" "--" node "D:/a b/app/node_modules/next/dist/bin/next" build "D:/a b/app"`,
    );
  });
});

// PowerShell takes the typographic quotes of text copied from a document for
// its own: the single ones for `'`, the double ones for `"`.
describe("acceptCommandOf on Windows, for words with typographic quotes", () => {
  it.each<Typed>([
    { typed: "'Director’’s $5'", word: "Director’s $5" },
    { typed: '"‘quoted’"', word: "‘quoted’" },
    { typed: '"‚low‛"', word: "‚low‛" },
    { typed: "'the “blue” shop'", word: "the “blue” shop" },
    { typed: "'„low”'", word: "„low”" },
  ])("writes $word so that PowerShell reads it back", ({ typed, word }) => {
    expect.hasAssertions();

    const request = { ...REQUEST, build: ["node", word] };

    expect(acceptCommandOf(request, WINDOWS)).toBe(
      `npx next-routes-lockfile update "--" node ${typed}`,
    );
  });
});
