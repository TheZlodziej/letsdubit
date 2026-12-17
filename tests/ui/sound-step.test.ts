// DUB-30: finding lines shows a step for laughs and sighs, between voices and grouping.
import { describe, expect, it } from "vitest";
import { STEPS, stepName } from "../../client/ui/src/features/speech/steps";

describe("Finding lines (DUB-30)", () => {
  it("has a step for laughs and sighs after telling the voices apart", () => {
    expect(STEPS.map(([k]) => k)).toEqual(["sound", "words", "voices", "sounds", "group"]);
    expect(stepName("sounds")).toBe("Listening for laughs and sighs");
  });
});
