import { describe, expect, it, vi } from "vitest";
import { printNextMatrix } from "./next-versions.ts";

vi.setConfig({ testTimeout: 1000 });

const INCOMPLETE = 1;
const ONCE = 1;

describe("the published version list", () => {
  it.each([
    "bad",
    "1.2.3\nfoo",
    "01.2.3",
    "16.2.9007199254740993",
    "16.9007199254740992.0",
    "9007199254740992.2.1",
    "16.2.0-nightly.00",
    "16.2.0-01.2",
    "16.2.0-K.0",
    "16.2.0",
    "1.2.3-",
    "1.2.3-rc..0",
    "16.3.0+",
    "16.3.0+metadata",
  ])("refuses malformed or duplicate versions including %j", (extra) => {
    expect.hasAssertions();

    const output = { write: vi.fn<(text: string) => void>() };
    const errors = { write: vi.fn<(text: string) => void>() };

    expect(
      printNextMatrix(["all", "16.2.0", "16.4.6", extra], output, errors),
    ).toBe(INCOMPLETE);
    expect(output.write).not.toHaveBeenCalled();
    expect(errors.write).toHaveBeenCalledTimes(ONCE);
  });
});
