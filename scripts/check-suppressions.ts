import { checkRepository } from "./check-repository.ts";
import process from "node:process";

process.exitCode = await checkRepository(process.cwd(), process.stdout);
