// DUB-56. Jakub, 20 Dec 17:49: "when older project is being updated show an overlay saying that it's updating the
// project files to latest version (and lock user operations). Also update the progress messages on the list (do like
// Copying files... Detecting characters... Detecting voice lines, etc.)".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { stepName, STEPS } from "../../client/ui/src/features/speech/steps";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const row = (state: Project["state"], more: Partial<Project> = {}): Project => ({ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state, percent: null, ...more });

async function openEditor(old: boolean) {
  const d = desktop();
  d.projects.rows = [row("ready")];
  d.projects.old = old;
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(d.projects.upgrades).toEqual(["p"]));
  return d;
}

describe("An older project is updated when it's opened", () => {
  it("covers the screen, says what it's doing, and takes no keys or buttons until it's done", async () => {
    const d = await openEditor(true);
    // Nothing yet: it only shows once there is something to do.
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => d.projects.upgrading!.progress(40));
    const box = screen.getByRole("alertdialog", { name: "Updating project" });
    expect(within(box).getByText(/Updating the project files to the latest version/)).toBeTruthy();
    expect((within(box).getByRole("progressbar", { name: "Updating project" }) as HTMLProgressElement).value).toBe(40);
    expect(within(box).getByText("40%")).toBeTruthy();
    expect(within(box).queryByRole("button")).toBeNull();
    expect(box.parentElement!.className).toBe("overlay");
    // Keys don't reach the editor under it (Space would play, Delete would remove a line).
    let reached = false;
    const under = () => { reached = true; };
    addEventListener("keydown", under);
    const key = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    expect(reached).toBe(false);
    expect(key.defaultPrevented).toBe(true);

    await act(async () => d.projects.upgrading!.done());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F13", bubbles: true }));
    expect(reached).toBe(true);
    removeEventListener("keydown", under);
  });

  it("shows nothing for a project that is up to date", async () => {
    await openEditor(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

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
    for (const [, name] of STEPS) expect(name.endsWith("…")).toBe(true);
    expect(STEPS.map(([k]) => k)).toEqual(["sound", "words", "voices", "group", "split", "takes"]);
    expect(STEPS.map(([, n]) => n).join()).not.toMatch(/Writing down|Telling the voices|Grouping/);
  });
});
