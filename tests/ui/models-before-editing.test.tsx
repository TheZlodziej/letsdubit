// DUB-67. Jakub, 21 Dec 19:12: "when you dont have all of the models (after update) it allowed me to edit even though it
// should not do that (it should force me to download the models first)".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop, FakeSpeech } from "./fakes/platform";

const row: Project = { id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null, needsVoices: true };

async function edit(missing: string[] | null) {
  const d = desktop();
  d.projects.rows = [row];
  if (missing) { d.speech.ready = false; d.speech.missing = missing; d.speech.left = 232_495_744; }
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  return d;
}

// DUB-169, finding 77: "Without the models you can create a project you can't edit."
describe("New project says when the models are missing", () => {
  const open = async (ready: boolean) => {
    const d = desktop();
    d.speech.ready = ready;
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByLabelText("From");
    fireEvent.click(within(dialog).getByLabelText("Find the characters and lines automatically"));
    return { d, dialog, create: () => within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement };
  };

  it("also with the lines not found automatically: it can be created, and the models downloaded there", async () => {
    const { d, dialog, create } = await open(false);
    expect(await within(dialog).findByText(/^Editing the project needs the models \(\d+ MB\)\.$/)).toBeTruthy();
    expect(create().disabled).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Download models" }));
    await act(async () => d.speech.finish());
    await waitFor(() => expect(within(dialog).queryByText(/needs the models/)).toBeNull());
  });

  it("says what finding the lines needs once that is on again", async () => {
    const { dialog, create } = await open(false);
    fireEvent.click(within(dialog).getByLabelText("Find the characters and lines automatically"));
    expect(await within(dialog).findByText(/^Finding the lines and splitting the voices needs the models/)).toBeTruthy();
    expect(create().disabled).toBe(true);
  });

  it("with every model here it says nothing", async () => {
    const { dialog, create } = await open(true);
    // On, it can be created only once the models are known to be here.
    fireEvent.click(within(dialog).getByLabelText("Find the characters and lines automatically"));
    await waitFor(() => expect(create().disabled).toBe(false));
    fireEvent.click(within(dialog).getByLabelText("Find the characters and lines automatically"));
    expect(within(dialog).queryByText(/needs the models/)).toBeNull();
    expect(create().disabled).toBe(false);
  });
});

describe("The editor needs every model first", () => {
  it("a model missing after an update covers the editor with Download, and nothing under it takes keys", async () => {
    const d = await edit([FakeSpeech.FILES[4]]);
    const box = await screen.findByRole("alertdialog", { name: "Download the models" });
    expect(box.parentElement!.className).toBe("ed-busy");
    expect(await within(box).findByText(/232 MB/)).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Download models" })).toBeTruthy();
    // Regenerating the voices isn't offered without the models.
    expect(screen.queryByRole("dialog", { name: "Regenerate the voices" })).toBeNull();
    let reached = false;
    const under = () => { reached = true; };
    addEventListener("keydown", under);
    const key = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    expect(reached).toBe(false);
    removeEventListener("keydown", under);
  });

  it("Download shows its progress, and once they're here the editor opens and asks about the voices", async () => {
    const d = await edit([FakeSpeech.FILES[4]]);
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    expect(d.speech.downloads).toBe(1);
    act(() => d.speech.step(30));
    const box = screen.getByRole("alertdialog", { name: "Download the models" });
    expect((within(box).getByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement).value).toBe(30);
    expect(within(box).getByRole("button", { name: "Stop the download" })).toBeTruthy();
    await act(async () => d.speech.finish());
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Download the models" })).toBeNull());
    expect(await screen.findByRole("dialog", { name: "Regenerate the voices" })).toBeTruthy();
  });

  it("a failed download keeps the cover, says why in red and offers Download again", async () => {
    const d = await edit(FakeSpeech.FILES);
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    await act(async () => d.speech.fail("No connection"));
    const box = await screen.findByRole("alertdialog", { name: "Download the models" });
    expect(within(box).getByRole("alert").textContent).toMatch(/No connection/);
    expect(within(box).getByRole("alert").classList.contains("err")).toBe(true);
    expect(within(box).getByRole("button", { name: "Download models" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Regenerate the voices" })).toBeNull();
  });

  it("with every model here the editor opens at once", async () => {
    await edit(null);
    expect(screen.queryByRole("alertdialog", { name: "Download the models" })).toBeNull();
    expect(await screen.findByRole("dialog", { name: "Regenerate the voices" })).toBeTruthy();
  });
});
