// DUB-57: the split voices in the editor (Jakub, 20 Dec 17:50: "so i can see the split voices in the editor").
// Each line's block draws its own original take; a lane's headphones play that character alone.
// docs/tasks/editor-voices/design.md.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { OriginalVoice, Project, Script } from "../../client/ui/src/ports";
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
  return d;
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const block = (text: string) => screen.getByRole("button", { name: new RegExp(`^Line at .*: ${text}$`) });
const status = () => document.querySelector(".footer-status")!.textContent ?? "";
const hear = (name: string) => screen.getByRole("button", { name: `Hear ${name} alone` });
const at = (s: number) => { video().currentTime = s; };

afterEach(cleanup);

describe("Each line shows its own voice (DUB-57)", () => {
  it("a line with an original take draws it in its block, where in the video it was cut from", async () => {
    await editor();
    const w = await waitFor(() => block("Early.").querySelector("[data-voice]") as HTMLElement);
    expect(w.dataset.voice).toBe("a");
    // 40 px a second: the take starts half a second into the line and is 1.4 s long.
    expect(w.style.left).toBe("20px");
    expect(w.style.width).toBe("56px");
    expect(block("Over her.").querySelector("[data-voice]")?.getAttribute("data-voice")).toBe("b");
  });

  it("a line without one draws none", async () => {
    await editor();
    await waitFor(() => expect(block("Early.").querySelector("[data-voice]")).not.toBeNull());
    expect(block("Nobody.").querySelector("[data-voice]")).toBeNull();
  });

  it("when the takes are made again after Save, the editor loads the new ones by itself", async () => {
    const d = await editor([]);
    expect(block("Early.").querySelector("[data-voice]")).toBeNull();
    d.projects.voices.p = VOICES;
    act(() => d.projects.remake("p"));
    await waitFor(() => expect(block("Early.").querySelector("[data-voice]")).not.toBeNull());
  });
});

describe("Hear one character alone (DUB-57)", () => {
  it("each character's lane has a headphones button; Unassigned has none", async () => {
    await editor();
    expect(hear("Vela").getAttribute("aria-pressed")).toBe("false");
    expect(hear("Vela").title).toBe("Hear Vela alone");
    expect(hear("Quill")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hear Unassigned alone" })).toBeNull();
  });

  it("pressed, the video is muted and Play plays only that character's takes from the playhead", async () => {
    const d = await editor();
    fireEvent.click(hear("Vela"));
    expect(hear("Vela").getAttribute("aria-pressed")).toBe("true");
    expect(video().muted).toBe(true);
    expect(status()).toContain("Hearing Vela alone");
    at(3);
    fireEvent.play(video());
    const p = d.sound.last();
    expect(p.atMs).toBe(3_000);
    expect(p.clips).toEqual([{ url: VOICES[0].url, fromMs: 2_500 }, { url: VOICES[2].url, fromMs: 8_000 }]);
    expect(p.volume).toBeGreaterThan(0);
  });

  it("seeking plays from the new place, pausing stops", async () => {
    const d = await editor();
    fireEvent.click(hear("Vela"));
    fireEvent.play(video());
    at(8.5);
    fireEvent.seeked(video());
    expect(d.sound.last().atMs).toBe(8_500);
    fireEvent.pause(video());
    expect(d.sound.playing).toBe(false);
  });

  it("the player's volume and Mute reach the takes", async () => {
    const d = await editor();
    fireEvent.click(hear("Vela"));
    fireEvent.play(video());
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.4" } });
    expect(d.sound.last().volume).toBeCloseTo(0.4);
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(d.sound.last().volume).toBe(0);
  });

  it("pressing it again brings the whole sound back", async () => {
    const d = await editor();
    fireEvent.click(hear("Vela"));
    fireEvent.play(video());
    fireEvent.click(hear("Vela"));
    expect(hear("Vela").getAttribute("aria-pressed")).toBe("false");
    expect(video().muted).toBe(false);
    expect(d.sound.playing).toBe(false);
  });

  it("pressing another character's moves it there; the Characters table marks the one heard", async () => {
    const d = await editor();
    fireEvent.click(hear("Vela"));
    fireEvent.click(hear("Quill"));
    expect(hear("Vela").getAttribute("aria-pressed")).toBe("false");
    expect(hear("Quill").getAttribute("aria-pressed")).toBe("true");
    fireEvent.play(video());
    expect(d.sound.last().clips).toEqual([{ url: VOICES[1].url, fromMs: 3_000 }]);
    const chars = screen.getByRole("listbox", { name: "Characters" });
    const quill = within(chars).getAllByRole("option")[1];
    expect(quill.querySelector("[data-heard]")).not.toBeNull();
    expect(within(chars).getAllByRole("option")[0].querySelector("[data-heard]")).toBeNull();
  });

  it("without original takes the buttons are disabled and say to download the voice split files", async () => {
    await editor([]);
    const b = screen.getByRole("button", { name: "Hear Vela alone" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Download the voice split files in Settings to hear a character alone");
  });
});
