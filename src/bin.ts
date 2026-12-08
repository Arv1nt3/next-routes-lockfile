#!/usr/bin/env node
import { callGitHub } from "./report/github-api.js";
import { currentFolder } from "./cli/current-folder.js";
import { outputOf } from "./cli/terminal.js";
import process from "node:process";
import { run } from "./cli/cli.js";
import { runBuild } from "./build/run-build.js";

// The arguments start after the path of Node.js and the path of this script.
const FIRST_ARGUMENT = 2;

const exitCode = await run(process.argv.slice(FIRST_ARGUMENT), {
  build: runBuild,
  cwd: currentFolder(),
  environment: process.env,
  github: callGitHub,
  platform: process.platform,
  stderr: outputOf("stderr"),
  stdout: outputOf("stdout"),
});
// An output that could not be written has set the exit code already, and
// that failure counts for more than what the run found.
process.exitCode ??= exitCode;
