// DUB-104. Jakub, 23 Dec: "saving video with deleted part makes dialogs one on top of another which is weird".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const VOICES = "Making the voices";
const CUT = "Making the video without the cut parts";

async function editor() {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null } as Project];
  d.projects.scripts.p = {
    characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
    lines: [{ id: "a", character: "v", startMs: 2_000, endMs: 4_000, text: "Early." }],
  };
  render(<App platform={d.platform} />);
  const row = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(row.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
  await waitFor(() => expect(within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option")).toHaveLength(1));
  return d;
}

/** Marks the video from 10 s to its end, and presses Save: the question is open. */
function saveCut() {
  const o = document.querySelector("[data-original]") as HTMLElement;
  o.getBoundingClientRect = () => ({ left: 0, right: 1320, top: 0, bottom: 28, width: 1320, height: 28, x: 0, y: 0, toJSON() {} });
  fireEvent.contextMenu(o, { clientX: 400 });
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete from here to the end" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

/** Every dialog on the screen, by its title. */
const dialogs = () => [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].map((b) => b.querySelector("h2")!.title);

afterEach(cleanup);

describe("The lines editor shows one dialog at a time (DUB-104)", () => {
  it("saving changed lines and a deleted part: the voices, then the cut, then the new video's voices", async () => {
    const d = await editor();
    fireEvent.change(screen.getByLabelText("Colour of Vela"), { target: { value: "#112233" } });
    saveCut();
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
    expect(d.projects.saved).toHaveLength(1);
    await waitFor(() => expect(dialogs()).toEqual([CUT]));

    act(() => d.projects.voicesAt("p", 30, "split"));
    expect(dialogs()).toEqual([VOICES]);
    act(() => d.projects.remake("p"));
    expect(dialogs()).toEqual([CUT]);

    act(() => { d.projects.update("p", { state: "ready", percent: null, lengthMs: 10_000 }); });
    await waitFor(() => expect(dialogs()).toEqual([]));
    act(() => d.projects.voicesAt("p", 10, "split"));
    expect(dialogs()).toEqual([VOICES]);
    // The cover stayed there all along: the voices weren't asked for again.
    expect(d.projects.madeVoices).toEqual(["p"]);
  });

  it("voices that start while a question is open wait for the answer, and leave it its keys", async () => {
    const d = await editor();
    saveCut();
    const question = dialogs();
    expect(question).toEqual(["Delete this part of the video?"]);
    act(() => d.projects.voicesAt("p", 30, "split"));
    expect(dialogs()).toEqual(question);

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(dialogs()).toEqual([VOICES]);
    expect(d.projects.recuts).toEqual([]);
  });
});
