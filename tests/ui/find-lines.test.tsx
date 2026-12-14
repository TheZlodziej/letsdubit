// DUB-7: Find lines and the speech model. Jakub (14 Dec): "is there lines recognition already?", "i want the accurate one".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const ready = (id: string, name: string): Project => ({ id, name, lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null });
const FOUND: Script = {
  characters: [{ id: "v1", name: "Voice 1", colour: "#9270ED" }, { id: "v2", name: "Voice 2", colour: "#E6579F" }],
  lines: [
    { id: "l1", character: "v1", startMs: 1000, endMs: 2500, text: "Hold the course." },
    { id: "l2", character: "v2", startMs: 3000, endMs: 4000, text: "Aye, captain!" },
  ],
};

async function openEditor(modelReady: boolean, script?: Script) {
  const d = desktop();
  d.projects.rows = [ready("p", "Pilot")];
  if (script) d.projects.scripts.p = script;
  d.speech.ready = modelReady;
  d.speech.result = FOUND;
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  return d;
}
const lines = () => within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option");
const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).queryAllByRole("option");

describe("Find lines (DUB-7)", () => {
  it("finds characters and lines with the hints given, step by step, into the draft (not saved)", async () => {
    const d = await openEditor(true);
    fireEvent.click(screen.getByRole("button", { name: "Find lines" }));
    const dialog = await screen.findByRole("dialog", { name: "Find lines" });
    await waitFor(() => expect(within(dialog).getByLabelText("Characters")).toBeTruthy());
    fireEvent.change(within(dialog).getByLabelText("Characters"), { target: { value: "2" } });
    fireEvent.change(within(dialog).getByLabelText("Spoken language"), { target: { value: "pl" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Find lines" }));
    expect(d.speech.finds).toEqual([{ id: "p", hints: { characters: 2, language: "pl" } }]);
    act(() => d.speech.step("words", 40));
    const steps = [...dialog.querySelectorAll("[data-step]")].map((s) => `${s.getAttribute("data-step")}:${s.getAttribute("data-state")}`);
    expect(steps).toEqual(["sound:done", "words:now", "voices:todo", "group:todo"]);
    expect((within(dialog).getByRole("progressbar", { name: "Write down what is said" }) as HTMLProgressElement).value).toBe(40);
    await act(async () => d.speech.finish());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(chars().map((c) => c.textContent)).toEqual(["1Voice 1", "2Voice 2"]);
    expect(lines().map((l) => l.textContent)).toEqual(["10:01.0Voice 1Hold the course.", "20:03.0Voice 2Aye, captain!"]);
    expect(screen.getByText("Not saved")).toBeTruthy();
    expect(d.projects.saved).toHaveLength(0);
  });

  it("says it replaces the lines you have, and Discard brings them back", async () => {
    const d = await openEditor(true, { characters: [], lines: [{ id: "x", character: null, startMs: 0, endMs: 1000, text: "Mine." }] });
    fireEvent.click(screen.getByRole("button", { name: "Find lines" }));
    const dialog = await screen.findByRole("dialog", { name: "Find lines" });
    expect(dialog.textContent).toContain("This replaces the 1 line you have");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Find lines" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Find lines" }));
    await act(async () => d.speech.finish());
    expect(lines()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(lines().map((l) => l.textContent)).toEqual(["10:00.0NobodyMine."]);
  });

  it("Stop ends it and keeps the draft; a failure says why", async () => {
    const d = await openEditor(true);
    fireEvent.click(screen.getByRole("button", { name: "Find lines" }));
    const dialog = await screen.findByRole("dialog", { name: "Find lines" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Find lines" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Find lines" }));
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Stop" })));
    expect(d.speech.stopped).toBe(1);
    expect(within(dialog).queryByRole("alert")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Find lines" }));
    await act(async () => d.speech.fail("the video has no sound"));
    expect(within(dialog).getByRole("alert").textContent).toBe("the video has no sound");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(lines()).toHaveLength(0);
  });

  it("without the model it offers the download first, then lets you start", async () => {
    const d = await openEditor(false);
    fireEvent.click(screen.getByRole("button", { name: "Find lines" }));
    const dialog = await screen.findByRole("dialog", { name: "Find lines" });
    await within(dialog).findByText("Not downloaded (611 MB)");
    expect(within(dialog).getByRole("button", { name: "Find lines" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Download" }));
    act(() => d.speech.step(55));
    expect((within(dialog).getByRole("progressbar", { name: "Downloading the speech model" }) as HTMLProgressElement).value).toBe(55);
    await act(async () => d.speech.finish());
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Find lines" }).hasAttribute("disabled")).toBe(false));
  });
});

describe("Settings: Speech model (DUB-7)", () => {
  async function openSettings(modelReady: boolean) {
    const d = desktop();
    d.speech.ready = modelReady;
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    return { d, group: await screen.findByRole("region", { name: "Speech model" }) };
  }

  it("downloads the model with progress, and a failed download can be tried again", async () => {
    const { d, group } = await openSettings(false);
    fireEvent.click(await within(group).findByRole("button", { name: "Download" }));
    act(() => d.speech.step(10));
    await act(async () => d.speech.fail("offline"));
    expect(within(group).getByRole("alert").textContent).toBe("The download stopped: offline. Press Download to try again.");
    fireEvent.click(within(group).getByRole("button", { name: "Download" }));
    await act(async () => d.speech.finish());
    expect(within(group).getByRole("status").textContent).toBe("Ready");
    expect(d.speech.downloads).toBe(2);
  });

  it("a ready model shows Ready and no Download", async () => {
    const { group } = await openSettings(true);
    await within(group).findByText("Ready");
    expect(within(group).queryByRole("button", { name: "Download" })).toBeNull();
  });
});
