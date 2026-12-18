# Sourced by the mutation step only. Vitest would append one test report
# per mutant, even though a failed test is how it detects a mutation.
mutation_summary() {
  node --input-type=module - "$1" "$2" <<'NODE'
import { readFile } from "node:fs/promises";
import { stripVTControlCharacters } from "node:util";

const [, , path, status] = process.argv;
const { SHARD, TOTAL } = process.env;
console.log("### Mutation tests · shard " + SHARD + " of " + TOTAL + "\n");
if (status !== "0") console.log("**Failed.** See the step log for the error.\n");

// Publish only numeric totals from the pinned clear-text reporter.
const log = stripVTControlCharacters(await readFile(path, "utf8"));
const rows = log.split("\n").filter(line => /^All files\s*\|/u.test(line));
const fields = rows[0]?.split("|").map(field => field.trim());
if (rows.length === 1 && fields.length === 9 && /^\d+\.\d+$/u.test(fields[1]) &&
    fields.slice(3, 8).every(field => /^\d+$/u.test(field))) {
  console.log("| Score | Killed | Timed out | Survived | No coverage | Errors |");
  console.log("| ---: | ---: | ---: | ---: | ---: | ---: |");
  console.log("| " + fields[1] + "% | " + fields.slice(3, 8).join(" | ") + " |");
} else {
  console.log("Stryker totals unavailable. See the step log.");
}
NODE
}

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  summary="$GITHUB_STEP_SUMMARY"
  unset GITHUB_STEP_SUMMARY
  # Include failures of both the command and the instrumented file count.
  trap 'mutation_summary "$log" "$?" >> "$summary" || echo "::warning::Could not write the mutation summary. See the step log."' EXIT
fi
