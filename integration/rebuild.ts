// The custom command runs in the isolated project's root, two levels below
// the repository. Use a single shell command as a build script would.
// Keep the arguments identical for cmd.exe and sh.
const APP = "fixtures/existing-adapter";
const BUILD = `node ../../node_modules/next/dist/bin/next build ${APP}`;
const MODE = `${BUILD} --experimental-build-mode`;
const splitBuild = (): string => `${MODE} compile && ${MODE} generate`;

const edit = (action: string): string =>
  `node --input-type=module --eval "import fs from 'node:fs/promises'; ${action}"`;

// A route that only the second build can see.
const SECOND = `${APP}/app/second`;
const addPage = edit(
  `await fs.mkdir('${SECOND}'); await fs.copyFile('${APP}/app/page.jsx', '${SECOND}/page.jsx')`,
);
const secondBuild = (): string => `${BUILD} && ${addPage} && ${BUILD}`;

const withChangedId = (task: string): string => {
  const id = `${APP}/.next/BUILD_ID`;
  const action =
    task === "missing"
      ? `await fs.unlink('${id}')`
      : `await fs.writeFile('${id}', 'different-build')`;
  return `${BUILD} && ${edit(action)}`;
};

export { APP, secondBuild, splitBuild, withChangedId };
