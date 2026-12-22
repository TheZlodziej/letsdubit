// DUB-57: the split voices in the editor (Jakub, 20 Dec 17:50: "so i can see the split voices in the editor").
// Each line's block draws its own original take; a lane's headphones play that character alone.
// docs/tasks/editor-voices/design.md.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { OriginalVoice, Project, Script } from "../../client/ui/src/ports";
import { voiceTracks } from "../../client/ui/src/features/editor/Timeline";
import { desktop } from "./fakes/platform";

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "q", name: "Quill", colour: "#2FBAA4" }],
  lines: [
    { id: "a", character: "v", startMs: 2_000, endMs: 4_000, text: "Early." },
    { id: "b", character: "q", startMs: 3_000, endMs: 6_000, text: "Over her." },
    { id: "c", character: "v", startMs: 8_000, endMs: 9_000, text: "Later." },
    { id: "d", character: null, startMs: 20_000, endMs: 22_000, text: "Nobody." },
  ],
};
const voice = (line: string, character: string, fromMs: number, toMs: number): OriginalVoice =>
  ({ line, character, fromMs, toMs, url: `asset://localhost/p/original/${line}.wav`, wave: new Uint8Array(Math.round((toMs - fromMs) / 20)).fill(200) });
const VOICES = [voice("a", "v", 2_500, 3_900), voice("b", "q", 3_000, 5_500), voice("c", "v", 8_000, 9_000)];

async function editor(voices: OriginalVoice[] = VOICES) {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null } as Project];
  d.projects.scripts.p = structuredClone(SCRIPT);
  d.projects.voices.p = voices;
  render(<App platform={d.platform} />);
  const row = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(row.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option")).toHaveLength(4));
  await waitFor(() => expect(d.projects.originalsAsked).toBeGreaterThan(0));
  // The editor listens for the voices once it knows the models are here.
  await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
  return d;
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const status = () => document.querySelector(".footer-status")!.textContent ?? "";
const solo = (name: string) => screen.getByRole("button", { name: `Solo ${name}` });
const at = (s: number) => { video().currentTime = s; };

afterEach(cleanup);

// Jakub, 20 Dec 21:44: "I meant each person should be assigned a voice track".
describe("Each character has a voice track (DUB-57)", () => {
  it("a character's lane shows their voice track; Unassigned, with no takes, has none", async () => {
    await editor();
    await waitFor(() => expect(document.querySelector('[data-voice-track="Vela"]')).not.toBeNull());
    expect(document.querySelector('[data-voice-track="Quill"]')).not.toBeNull();
    expect(document.querySelector('[data-voice-track="Unassigned"]')).toBeNull();
  });

  it("the track is the character's takes where they were cut from, 50 values a second", () => {
    const t = voiceTracks(VOICES, SCRIPT.lines, 33_000).get("v")!;
    expect(t.length).toBe(1_650);
    expect(t[124]).toBe(0);
    expect(t[125]).toBe(200);
    expect(t[194]).toBe(200);
    expect(t[300]).toBe(0);
    expect(t[400]).toBe(200);
  });

  // Jakub, 20 Dec 21:13: "merging characters doesnt work at all - their voices do not merge".
  it("a merged character's track holds both voices, before Save", () => {
    const merged = SCRIPT.lines.map((l) => (l.character === "q" ? { ...l, character: "v" } : l));
    const t = voiceTracks(VOICES, merged, 33_000);
    expect(t.has("q")).toBe(false);
    expect(t.get("v")![200]).toBe(200);
  });

  it("when the takes are made again after Save, the editor loads the new ones by itself", async () => {
    const d = await editor([]);
    expect(document.querySelector("[data-voice-track]")).toBeNull();
    d.projects.voices.p = VOICES;
    act(() => d.projects.remake("p"));
    await waitFor(() => expect(document.querySelector('[data-voice-track="Vela"]')).not.toBeNull());
  });
});

describe("Solo characters: only theirs are heard (DUB-57)", () => {
  it("each character's lane has a headphones button; Unassigned has none", async () => {
    await editor();
    expect(solo("Vela").getAttribute("aria-pressed")).toBe("false");
    expect(solo("Vela").title).toBe("Solo Vela: hear only the soloed characters");
    expect(solo("Quill")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Solo Unassigned" })).toBeNull();
  });

  it("pressed, the video is muted and Play plays only that character's takes from the playhead", async () => {
    const d = await editor();
    fireEvent.click(solo("Vela"));
    expect(solo("Vela").getAttribute("aria-pressed")).toBe("true");
    expect(video().muted).toBe(true);
    expect(status()).toContain("Hearing only Vela");
    at(3);
    fireEvent.play(video());
    const p = d.sound.last();
    expect(p.atMs).toBe(3_000);
    expect(p.clips).toEqual([{ url: VOICES[0].url, fromMs: 2_500 }, { url: VOICES[2].url, fromMs: 8_000 }]);
    expect(p.volume).toBeGreaterThan(0);
  });

  it("seeking plays from the new place, pausing stops", async () => {
    const d = await editor();
    fireEvent.click(solo("Vela"));
    fireEvent.play(video());
    at(8.5);
    fireEvent.seeked(video());
    expect(d.sound.last().atMs).toBe(8_500);
    fireEvent.pause(video());
    expect(d.sound.playing).toBe(false);
  });

  it("the player's volume and Mute reach the takes", async () => {
    const d = await editor();
    fireEvent.click(solo("Vela"));
    fireEvent.play(video());
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.4" } });
    expect(d.sound.last().volume).toBeCloseTo(0.4);
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(d.sound.last().volume).toBe(0);
  });

  it("pressing it again brings the whole sound back", async () => {
    const d = await editor();
    fireEvent.click(solo("Vela"));
    fireEvent.play(video());
    fireEvent.click(solo("Vela"));
    expect(solo("Vela").getAttribute("aria-pressed")).toBe("false");
    expect(video().muted).toBe(false);
    expect(d.sound.playing).toBe(false);
  });

  // Jakub, 20 Dec 21:13: "cannot hear multiple characters at the same time".
  it("several characters can be soloed at once, and the Characters table stays as it was", async () => {
    const d = await editor();
    fireEvent.click(solo("Vela"));
    fireEvent.click(solo("Quill"));
    expect(solo("Vela").getAttribute("aria-pressed")).toBe("true");
    expect(solo("Quill").getAttribute("aria-pressed")).toBe("true");
    expect(status()).toContain("Hearing only Vela and Quill");
    fireEvent.play(video());
    expect(d.sound.last().clips.map((c) => c.fromMs)).toEqual([2_500, 3_000, 8_000]);
    fireEvent.click(solo("Vela"));
    expect(d.sound.last().clips).toEqual([{ url: VOICES[1].url, fromMs: 3_000 }]);
    // Jakub, 20 Dec 21:13: the headphones in the Characters table were wrong, and not needed.
    const chars = screen.getByRole("listbox", { name: "Characters" });
    expect(chars.querySelector("svg")).toBeNull();
  });

  // Jakub, 20 Dec 21:13: "merging characters doesnt work at all - their voices do not merge".
  it("a merged character's solo plays the voices of both, before Save", async () => {
    const d = await editor();
    fireEvent.click(within(screen.getByRole("listbox", { name: "Characters" })).getAllByRole("option")[1]);
    fireEvent.click(screen.getByRole("button", { name: "Merge character" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Merge into Vela" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Solo Quill" })).toBeNull());
    fireEvent.click(solo("Vela"));
    fireEvent.play(video());
    expect(d.sound.last().clips.map((c) => c.fromMs)).toEqual([2_500, 3_000, 8_000]);
  });

  it("without original takes the buttons are disabled and say to download the voice split files", async () => {
    await editor([]);
    const b = screen.getByRole("button", { name: "Solo Vela" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Download the voice split files in Settings to solo a character");
  });
});

// Jakub, 20 Dec 22:36: "Can we have some progress when the voices are being done like whole screen grayed out and then
// spinner in the middle with % progress and description of whats happening".
// Jakub, 21 Dec 01:05: "We dont need the spinner if it has percentage. remove that and make it more consistent with the
// rest of the ui": no spinner, and the percent sits beside the bar as in Moving projects.
describe("While the voices are made, the screen is covered with the percent and what's happening (DUB-57)", () => {
  it("after Save, while the voices are made again", async () => {
    const d = await editor();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => d.projects.voicesAt("p", 30, "split"));
    const box = screen.getByRole("alertdialog", { name: "Making the voices" });
    expect(box.parentElement!.className).toBe("ed-busy");
    expect(box.querySelector(".spin-dot")).toBeNull();
    expect(box.querySelector("[data-percent]")!.className).toBe("mono lbl");
    expect(box.querySelector("[data-percent]")!.nextElementSibling!.tagName).toBe("PROGRESS");
    expect(box.getAttribute("style")).toBeNull();
    expect(within(box).getByText("30%")).toBeTruthy();
    expect(within(box).getByText("Splitting voices from music…")).toBeTruthy();
    act(() => d.projects.voicesAt("p", 70, "takes"));
    expect(within(box).getByText("70%")).toBeTruthy();
    expect(within(box).getByText("Saving each voice…")).toBeTruthy();
    // Keys don't reach the editor under it.
    const key = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    act(() => d.projects.remake("p"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("a project opened without its voices: the same cover", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null } as Project];
    d.projects.scripts.p = structuredClone(SCRIPT);
    d.projects.voiceless = true;
    render(<App platform={d.platform} />);
    const row = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(row.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await waitFor(() => expect(d.projects.making).not.toBeNull());
    act(() => d.projects.making!.progress(12, "split"));
    const box = screen.getByRole("alertdialog", { name: "Making the voices" });
    expect(box.querySelector(".spin-dot")).toBeNull();
    expect(box.querySelector("[data-percent]")!.className).toBe("mono lbl");
    expect(box.querySelector("[data-percent]")!.nextElementSibling!.tagName).toBe("PROGRESS");
    expect(box.getAttribute("style")).toBeNull();
    expect(within(box).getByText("12%")).toBeTruthy();
    expect(within(box).getByText("Splitting voices from music…")).toBeTruthy();
    await act(async () => d.projects.making!.done());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

// Jakub, 20 Dec 22:48: "Also status bar with 'Save to ....' (save to recalculate voice lines? some sort of
// notification that says that). Do the same for removal of part".
describe("The status bar says Save updates the voices (DUB-57)", () => {
  it("after a line is moved, until it's saved", async () => {
    await editor();
    fireEvent.click(within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option")[0]);
    const into = document.getElementById("ln-in") as HTMLInputElement;
    fireEvent.change(into, { target: { value: "1.5" } });
    fireEvent.keyDown(into, { key: "Enter" });
    await waitFor(() => expect(status()).toContain("Not saved. Save to update the voices"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).not.toContain("Save to update the voices"));
  });

  it("after a part is marked to delete", async () => {
    await editor();
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 1320, top: 0, bottom: 28, width: 1320, height: 28, x: 0, y: 0, toJSON() {} });
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", 10 * 40);
    ev("pointermove", 12 * 40);
    ev("pointerup", 12 * 40);
    fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: /^Delete \d/ }));
    await waitFor(() => expect(status()).toContain("Not saved. Save to delete the marked parts and update the voices"));
  });

  it("not for a change that leaves the voices as they are, like a colour", async () => {
    await editor();
    fireEvent.change(screen.getByLabelText("Colour of Vela"), { target: { value: "#112233" } });
    await waitFor(() => expect(status()).toContain("Not saved"));
    expect(status()).not.toContain("Save to");
  });
});
