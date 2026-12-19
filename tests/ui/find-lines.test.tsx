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
    expect(within(r).getByText("Writing down what is said")).toBeTruthy();
    expect((within(r).getByRole("progressbar", { name: "Writing down what is said" }) as HTMLProgressElement).value).toBe(42);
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
    await within(dialog).findByText("Pick a model to find the lines with, then download it.");
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Download Whisper Large v3 Turbo" }));
    act(() => d.speech.step(55));
    expect((within(dialog).getByRole("progressbar", { name: "Downloading the lines recognition model" }) as HTMLProgressElement).value).toBe(55);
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
    return { d, group: await screen.findByRole("region", { name: "Lines recognition" }) };
  }

  it("downloads the model with progress, and a failed download can be tried again", async () => {
    const { d, group } = await openSettings(false);
    fireEvent.click(await within(group).findByRole("button", { name: "Download Whisper Large v3 Turbo" }));
    act(() => d.speech.step(10));
    await act(async () => d.speech.fail("offline"));
    // Changed by DUB-47: errors go in the status bar, red (Jakub, 19 Dec 22:08).
    expect(document.querySelector(".footer-error")!.textContent).toBe("The download stopped: offline. Press Download to try again.");
    fireEvent.click(within(group).getByRole("button", { name: "Download Whisper Large v3 Turbo" }));
    await act(async () => d.speech.finish());
    expect(await within(group).findByRole("button", { name: "Remove Whisper Large v3 Turbo" })).toBeTruthy();
    expect(d.speech.downloads).toBe(2);
  });

  // Model names were left out at first; Jakub, 16 Dec: "no model name in settings (keep the size but name is important)".
  it("\"Remove AI labels … Why does it have status?\": one plain heading, no status", async () => {
    const { group } = await openSettings(true);
    await within(group).findByRole("button", { name: "Remove Whisper Large v3 Turbo" });
    expect(within(group).getByText("Lines recognition model")).toBeTruthy();
    expect(group.textContent).not.toMatch(/voice model|\bAI\b/);
    expect(within(group).queryByRole("status")).toBeNull();
    expect(within(group).queryByRole("button", { name: "Download Whisper Large v3 Turbo" })).toBeNull();
  });
});

describe("New project without a model, and without finding lines (Jakub, 16 Dec)", () => {
  it("\"When user doesn't have a model installed, let him pick from a list then install it. Do not suggest any models.\"", async () => {
    const d = desktop();
    d.speech.none();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = await screen.findByRole("dialog", { name: "New project" });
    const list = await within(dialog).findByRole("radiogroup", { name: "Lines recognition model" });
    const radios = within(list).getAllByRole("radio");
    expect(radios.map((r) => r.querySelector(".model-name")!.firstChild!.textContent)).toEqual(["Whisper Large v3 Turbo", "Whisper Small", "Whisper Base"]);
    expect(radios.every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect((within(dialog).getByRole("button", { name: "Download" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(list).getByRole("radio", { name: /Whisper Small/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Download Whisper Small" }));
    await waitFor(() => expect(d.speech.downloads).toBe(1));
    expect(d.speech.chose).toEqual(["small"]);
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
    expect(within(dialog).queryByRole("radiogroup", { name: "Lines recognition model" })).toBeNull();
    expect(within(dialog).queryByLabelText("Characters")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.hints.at(-1)).toEqual({ characters: null, language: null, skip: true }));
  });
});
