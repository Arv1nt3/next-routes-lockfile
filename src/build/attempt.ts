import type { Failure } from "../report/report.js";

/** A step that gives a value, or the reason it could not. */
type Attempt<Value> =
  | { readonly failure: Failure; readonly ok: false }
  | { readonly ok: true; readonly value: Value };

/**
 * Wraps the value of a step that worked.
 * @param value - What the step gives.
 * @returns The attempt.
 */
const succeeded = <Value>(value: Value): Attempt<Value> => ({
  ok: true,
  value,
});

/**
 * Describes a step that did not work.
 * @param headline - What went wrong, in one sentence.
 * @param detail - What to do about it.
 * @returns The attempt.
 */
const failed = <Value>(headline: string, detail: string): Attempt<Value> => ({
  failure: { detail, headline },
  ok: false,
});

export { failed, succeeded };
export type { Attempt };
