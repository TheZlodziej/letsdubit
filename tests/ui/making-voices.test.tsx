// DUB-56. Jakub, 20 Dec 17:49: "update the progress messages on the list (do like
// Copying files... Detecting characters... Detecting voice lines, etc.)".
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { stepName, STEPS } from "../../client/ui/src/features/speech/steps";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const row = (state: Project["state"], more: Partial<Project> = {}): Project => ({ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state, percent: null, ...more });

describe("The projects list says what it's doing in the same way each time", () => {
  const note = async (p: Project) => {
    const d = desktop();
    d.projects.rows = [p];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    return (name.closest(".tr") as HTMLElement);
  };

  it("Copying files…", async () => {
    expect(within(await note(row("copying", { percent: 10 }))).getByText("Copying files…")).toBeTruthy();
  });

  it("Detecting voice lines… and Detecting characters…", async () => {
    expect(within(await note(row("finding", { step: "words", percent: 10 }))).getByText("Detecting voice lines…")).toBeTruthy();
    expect(stepName("voices")).toBe("Detecting characters…");
  });

  it("every step ends in an ellipsis and none uses the old words", () => {
    for (const [step] of STEPS) expect(stepName(step).endsWith("…")).toBe(true);
    expect(STEPS.map(([k]) => k)).toEqual(["sound", "words", "voices", "group", "split", "takes"]);
    expect(STEPS.map(([, n]) => n).join()).not.toMatch(/Writing down|Telling the voices|Grouping/);
  });
});
