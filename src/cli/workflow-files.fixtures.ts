import { isList, isMapping } from "../shared/guards.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { parse } from "yaml";
import path from "node:path";

/** A mapping of a YAML file: a workflow, an action, a job or a step. */
type Mapping = Readonly<Record<string, unknown>>;

const ROOT = path.resolve(import.meta.dirname, "../..");

/**
 * Reads a file of the repository.
 * @param file - Its path from the root of the repository.
 * @returns Its text.
 */
const readRepositoryFile = async (file: string): Promise<string> => {
  const text = await fs.readFile(path.join(ROOT, file), "utf8");
  return text;
};

/**
 * Takes a value that has to be a mapping, and stops the test when it is not.
 * @param value - The value.
 * @param what - What the value is, for the message.
 * @returns The value.
 */
const mappingOf = (value: unknown, what: string): Mapping => {
  assert.ok(isMapping(value), `${what} is not a mapping.`);
  return value;
};

/**
 * Reads a YAML file of the repository as GitHub reads it, so that a test
 * sees the values of its keys and not text that looks like them, such as a
 * line of a block of text.
 * @param file - Its path from the root of the repository.
 * @returns What its top level maps.
 */
const readYamlFile = async (file: string): Promise<Mapping> => {
  const text = await readRepositoryFile(file);
  return mappingOf(parse(text), file);
};

// A job that calls another workflow has no steps of its own.
const NO_STEPS: readonly unknown[] = [];

/**
 * The steps of every job of a workflow, in the order they are written.
 * @param workflow - What the workflow maps.
 * @returns What each step maps.
 */
const stepsOf = (workflow: Mapping): Mapping[] =>
  Object.entries(mappingOf(workflow["jobs"], "jobs")).flatMap(
    ([name, job]: readonly [string, unknown]) => {
      const steps = mappingOf(job, name)["steps"] ?? NO_STEPS;
      assert.ok(isList(steps), `The steps of ${name} are not a list.`);
      return steps.map((step) => mappingOf(step, `A step of ${name}`));
    },
  );

/**
 * What a step hands its action under `with`.
 * @param step - What the step maps.
 * @returns The inputs, none when the step has no `with`.
 */
const inputsOf = (step: Mapping): Mapping =>
  mappingOf(step["with"] ?? {}, "with");

// Read action references only in workflow, job and step positions. Include
// the misspelled singular key in this separate check so that a dropped step
// cannot silently reduce the number of setup actions expected.
const STEP_KEYS: ReadonlySet<string> = new Set(["step", "steps"]);

/**
 * Finds action references without treating user data as executable steps.
 * @param value - A parsed workflow, step or list of steps.
 * @returns The actions and reusable workflows in document order.
 */
const usesIn = (value: unknown): string[] => {
  if (isList(value)) {
    return value.flatMap((step) => usesIn(step));
  }
  if (!isMapping(value)) {
    return [];
  }
  const { jobs, uses } = value;
  if (isMapping(jobs)) {
    return Object.values(jobs).flatMap((job) => usesIn(job));
  }
  const steps = Object.entries(value)
    .filter(([key]: readonly [string, unknown]) => STEP_KEYS.has(key))
    .flatMap(([, items]: readonly [string, unknown]) => usesIn(items));
  return typeof uses === "string" ? [uses, ...steps] : steps;
};

export {
  inputsOf,
  mappingOf,
  readRepositoryFile,
  readYamlFile,
  stepsOf,
  usesIn,
};
export type { Mapping };
