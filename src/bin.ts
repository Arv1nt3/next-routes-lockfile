#!/usr/bin/env node
import process from "node:process";
import { run } from "./cli/cli.js";
import { runBuild } from "./build/run-build.js";

// The arguments start after the path of Node.js and the path of this script.
const FIRST_ARGUMENT = 2;

process.exitCode = await run(process.argv.slice(FIRST_ARGUMENT), {
  build: runBuild,
  cwd: process.cwd(),
  environment: process.env,
  stderr: process.stderr,
  stdout: process.stdout,
});
