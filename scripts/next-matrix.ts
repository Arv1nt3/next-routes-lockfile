import { printNextMatrix } from "./next-versions.ts";
import process from "node:process";

// What comes after the paths of Node.js and of this file.
const FIRST_ARGUMENT = 2;

process.exitCode = printNextMatrix(
  process.argv.slice(FIRST_ARGUMENT),
  process.stdout,
  process.stderr,
);
