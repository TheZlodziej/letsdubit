// DUB-128, Jakub, 25 Dec: "when i change start of my take it does't do anything" and "The original waveform should be only
// of the character so you know when to start (or maybe a toggle to switch between all and just the character)".
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PartyRecord } from "../../client/ui/src/features/record/PartyRecord";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { ClipFile, OriginalVoice, PlayerPort, Project, Recording, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
  lines: [
    { id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." },
    { id: "b", character: "b", startMs: 12_000, endMs: 13_000, text: "Seal it." },
  ],
};
/** Vela speaks 10.5 to 11.5 s, Bolt 12 to 13 s. */
const VOICES: OriginalVoice[] = [
  { line: "a", character: "v", fromMs: 10_500, toMs: 11_500, url: "", wave: new Uint8Array(50).fill(200) },
  { line: "b", character: "b", fromMs: 12_000, toMs: 13_000, url: "", wave: new Uint8Array(50).fill(200) },
];

let frames: FrameRequestCallback[] = [];
let log: string[] = [];
beforeEach(() => {
  frames = [];
  log = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  const taking = (what: string) => function (this: HTMLMediaElement) { if (this.matches("[data-take]")) log.push(what === "play" ? `play from ${this.currentTime.toFixed(2)}` : what); return Promise.resolve(); };
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(taking("play"));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(taking("pause") as () => void);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  // One bar each 20 ms: the tracks show 7 to 13 s.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const tick = (s: number) => act(() => {
  (document.querySelector("video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
async function record(voices: OriginalVoice[] = VOICES) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  projects.voices.p = voices;
  projects.waveform = async () => new Uint8Array(1500).fill(100);
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  takes.seed("p", "a", "recorded", 10_000);
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
  await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
  return takes;
}
/** From when to when (s in the video) the Original track shows sound. */
const shown = () => {
  const on = [...document.querySelectorAll<HTMLElement>('[data-track="original"] .rec-wave > span')].map((b) => parseFloat(b.style.height) > 2);
  return on.includes(true) ? [7 + on.indexOf(true) / 50, 7 + (on.lastIndexOf(true) + 1) / 50] : null;
};
const everyones = () => screen.queryByRole("button", { name: "Show everyone's sound" });

describe("Move take start", () => {
  it("plays the Preview again from its beginning, with the take in its new place (DUB-185)", async () => {
    const takes = await record();
    fireEvent.click(screen.getByRole("button", { name: /^Preview/ }));
    tick(10.5);
    expect(log.at(-1)).toBe("play from 0.57");
    fireEvent.click(screen.getByRole("button", { name: "Move take 0.1 seconds earlier" }));
    const video = document.querySelector("video") as HTMLVideoElement;
    expect([log.at(-1), video.currentTime]).toEqual(["pause", 7]);
    expect(screen.getByRole("button", { name: /^Stop/ })).toBeTruthy();
    tick(9.8);
    expect(log.at(-1)).toBe("pause");
    tick(9.9);
    expect(log.at(-1)).toBe("play from 0.07");
    for (let i = 0; i < 9; i++) fireEvent.click(screen.getByRole("button", { name: "Move take 0.1 seconds later" }));
    expect(video.currentTime).toBe(7);
    tick(10.7);
    expect(log.at(-1)).toBe("pause");
    tick(10.8);
    expect(log.at(-1)).toBe("play from 0.07");
    expect(takes.calls.at(-1)).toBe("move a 800");
  });

  it("sends the host a take moved to before the video's start without the part before it", async () => {
    const sent: [number, number[]][] = [];
    const takes = new PartyTakes([{ id: "a", startMs: 0, endMs: 1_000 }], (_, at, rec: Recording) => sent.push([at, [...rec.samples]]));
    await takes.save("p", "a", 0, { rate: 10, samples: Float32Array.of(1, 2, 3, 4) });
    await takes.move("p", "a", -200);
    await takes.keep("p", "a");
    await takes.move("p", "a", 300);
    await takes.keep("p", "a");
    expect(sent).toEqual([[0, [3, 4]], [300, [1, 2, 3, 4]]]);
  });
});

describe("The Original waveform", () => {
  // Jakub, 31 Dec: "Remove the button of hearing other voices ... the waveform should show voice ur supposed to record only".
  it("shows only the character you record, with no button for everyone (DUB-202)", async () => {
    await record();
    await waitFor(() => expect(shown()).toEqual([10.5, 11.5]));
    expect(everyones()).toBeNull();
  });

  it("shows everyone when the line has no voice of its own", async () => {
    await record([{ ...VOICES[0], character: "b" }, VOICES[1]]);
    await waitFor(() => expect(shown()).toEqual([7, 13]));
  });

  it("shows a player in a party only their character too, from the clip", async () => {
    const wave = new Array(250).fill(0).fill(200, 125, 175);
    const clip = (voice?: number[]): ClipFile => ({ line: { ...SCRIPT.lines[0], character: "Vela" }, leadMs: 2_000, url: "clip.mp4", voice });
    const player = (c: ClipFile) => ({ clips: async () => [c] }) as unknown as PlayerPort;
    const roles = [{ name: "Vela", colour: "#8B5CF6", lines: 1, playedBy: "Ola", kept: 0 }];
    const open = (c: ClipFile) => render(<PartyRecord player={player(c)} roles={roles} takes={new PartyTakes([], () => {})} code="ABC-234" mic={new FakeMic("allowed")} deviceId={null} onDone={() => {}} />);
    open(clip(wave));
    await waitFor(() => expect(shown()).toEqual([10.5, 11.5]));
    cleanup();
    // An older host doesn't send it.
    open(clip());
    await waitFor(() => expect(screen.getByRole("region", { name: "Tracks" })).toBeTruthy());
    expect(shown()).toBeNull();
  });
});
