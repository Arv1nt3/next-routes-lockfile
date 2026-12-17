// The adapter can come from a different installation than the CLI that
// started the build. A package runner could fetch yet another version.
const CHECK_AGAIN =
  "In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.";

export { CHECK_AGAIN };
