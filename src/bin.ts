#!/usr/bin/env node
import { exitCodeAfter, outputOf } from "./cli/terminal.js";
import { callGitHub } from "./report/github-api.js";
import { currentFolder } from "./cli/current-folder.js";
import process from "node:process";
import { run } from "./cli/cli.js";
import { runBuild } from "./build/run-build.js";

// The arguments start after the path of Node.js and the path of this script.
const FIRST_ARGUMENT = 2;

const args = process.argv.slice(FIRST_ARGUMENT);
const exitCode = await run(args, {
  build: runBuild,
  cwd: await currentFolder(args, process.platform),
  environment: process.env,
  github: callGitHub,
  platform: process.platform,
  stderr: outputOf("stderr"),
  stdout: outputOf("stdout"),
});
process.exitCode = exitCodeAfter(exitCode);
