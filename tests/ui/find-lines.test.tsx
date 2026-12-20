// DUB-7: lines are found when a project is made. Jakub (14 Dec): "is there lines recognition already?",
// "Voice lines should not be generated in line edits but when you create a project. You should not be able
// to edit the project (lines editor) before the automatic detection completes", "Remove AI labels … Why does it have status?".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";

const row = (name: string) => screen.getByText(name, { selector: "[data-name]" }).closest(".tr") as HTMLElement;

async function newProject(modelReady: boolean) {
  const d = desktop();
  d.speech.ready = modelReady;
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  const dialog = await screen.findByRole("dialog", { name: "New project" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
  await within(dialog).findByText("space-pirates-ep4.mkv");
  return { d, dialog };
}

describe("Lines are found when a project is made (DUB-7)", () => {
  it("New project takes hints for finding lines and passes them on", async () => {
    const { d, dialog } = await newProject(true);
    await choose(within(dialog).getByLabelText("Characters"), "3");
    await choose(within(dialog).getByLabelText("Spoken language"), "pl");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.hints).toEqual([{ characters: 3, language: "pl" }]));
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const again = await screen.findByRole("dialog", { name: "New project" });
    fireEvent.click(within(again).getByRole("button", { name: "Select from files" }));
    await within(again).findByText("space-pirates-ep4.mkv");
    fireEvent.click(within(again).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.hints[1]).toEqual({ characters: null, language: null }));
  });

  it("\"You should not be able to edit the project before the automatic detection completes\": while lines are found there's no Edit, then there is", async () => {
    const { d, dialog } = await newProject(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await screen.findByText("space-pirates-ep4", { selector: "[data-name]" });
    const finding: Partial<Project> = { state: "finding", step: "words", percent: 42, lengthMs: 20_000 };
    act(() => void d.projects.update("p1", finding));
    const r = row("space-pirates-ep4");
    expect(within(r).getByText("Detecting voice lines…")).toBeTruthy();
    expect((within(r).getByRole("progressbar", { name: "Detecting voice lines…" }) as HTMLProgressElement).value).toBe(42);
    expect(within(r).queryByRole("button", { name: "Edit space-pirates-ep4" })).toBeNull();
    expect((within(r).getByRole("button", { name: "Delete space-pirates-ep4" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.doubleClick(within(r).getByText("space-pirates-ep4"));
    expect(screen.queryByLabelText("space-pirates-ep4 video")).toBeNull();
    fireEvent.click(within(r).getByRole("button", { name: "More for space-pirates-ep4" }));
    const items = screen.getAllByRole("menuitem").map((m) => m.textContent);
    expect(items).not.toContain("Edit");
    fireEvent.keyDown(document, { key: "Escape" });
    // Done, even with nobody speaking: now it opens.
    act(() => void d.projects.update("p1", { state: "ready", step: null, percent: null, characters: 0, lines: 0 }));
    fireEvent.click(within(row("space-pirates-ep4")).getByRole("button", { name: "Edit space-pirates-ep4" }));
    await screen.findByLabelText("space-pirates-ep4 video");
  });

  it("a failure says why on the row and offers Try again", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "unfinished", percent: null, error: "Can't find lines: out of memory" }];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    const r = name.closest(".tr") as HTMLElement;
    expect(within(r).getByText("Can't find lines: out of memory")).toBeTruthy();
    fireEvent.click(within(r).getByRole("button", { name: "Try again Pilot" }));
    await waitFor(() => expect(d.projects.retried).toEqual(["a"]));
  });

  it("without the model, New project offers the download and Create waits for it", async () => {
    const { d, dialog } = await newProject(false);
    await within(dialog).findByText("Finding the lines and splitting the voices needs the models (873 MB).");
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Download models" }));
    act(() => d.speech.step(55));
    expect((within(dialog).getByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement).value).toBe(55);
    await act(async () => d.speech.finish());
    await waitFor(() => expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("\"Voice lines should not be generated in line edits\": the editor has no Find lines", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null }];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    expect(screen.queryByRole("button", { name: /Find lines/ })).toBeNull();
  });
});

describe("Settings: Lines recognition (DUB-7)", () => {
  async function openSettings(modelReady: boolean) {
    const d = desktop();
    d.speech.ready = modelReady;
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    return { d, group: await screen.findByRole("region", { name: "Models" }) };
  }

  it("downloads the model with progress, and a failed download can be tried again", async () => {
    const { d, group } = await openSettings(false);
    fireEvent.click(await within(group).findByRole("button", { name: "Download models" }));
    act(() => d.speech.step(10));
    await act(async () => d.speech.fail("offline"));
    // Changed by DUB-47: errors go in the status bar, red (Jakub, 19 Dec 22:08).
    expect(document.querySelector(".footer-error")!.textContent).toBe("The download stopped: offline. Press Download to try again.");
    fireEvent.click(within(group).getByRole("button", { name: "Download models" }));
    await act(async () => d.speech.finish());
    expect(await within(group).findByRole("button", { name: "Remove models" })).toBeTruthy();
    expect(d.speech.downloads).toBe(2);
  });

  // Model names were left out at first; Jakub, 16 Dec: "no model name in settings (keep the size but name is important)".
  it("\"Remove AI labels … Why does it have status?\": one plain heading, no status", async () => {
    const { group } = await openSettings(true);
    await within(group).findByRole("button", { name: "Remove models" });
    expect(within(group).getByText("Lines recognition", { selector: ".model-group" })).toBeTruthy();
    expect(group.textContent).not.toMatch(/voice model|\bAI\b/);
    expect(within(group).queryByRole("status")).toBeNull();
    expect(within(group).queryByRole("button", { name: "Download models" })).toBeNull();
  });
});

describe("New project without a model, and without finding lines (Jakub, 16 Dec)", () => {
  // Was (16 Dec): "let him pick from a list then install it. Do not suggest any models." Changed by Jakub, 20 Dec
  // 18:12: "I think we should allow only the largest model tbh. The other ones makes no sense (we just press download
  // and it should download all of them from our repo)".
  it("without the models there is nothing to pick: one Download gets them all", async () => {
    const d = desktop();
    d.speech.none();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = await screen.findByRole("dialog", { name: "New project" });
    const download = await within(dialog).findByRole("button", { name: "Download models" });
    expect((download as HTMLButtonElement).disabled).toBe(false);
    expect(within(dialog).queryByRole("radiogroup", { name: /model/i })).toBeNull();
    expect(dialog.textContent).not.toMatch(/Whisper Small|Whisper Base/);
    fireEvent.click(download);
    await waitFor(() => expect(d.speech.downloads).toBe(1));
  });

  it("\"Add an option to skip automatic generation (Automatic subs enabled by default)\": off, no model is needed and nothing is found", async () => {
    const d = desktop();
    d.speech.none();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = await screen.findByRole("dialog", { name: "New project" });
    const auto = within(dialog).getByRole("checkbox", { name: "Find the characters and lines automatically" }) as HTMLInputElement;
    expect(auto.checked).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByText("space-pirates-ep4.mkv");
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(auto);
    expect(within(dialog).queryByRole("button", { name: "Download models" })).toBeNull();
    expect(within(dialog).queryByLabelText("Characters")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.hints.at(-1)).toEqual({ characters: null, language: null, skip: true }));
  });
});
