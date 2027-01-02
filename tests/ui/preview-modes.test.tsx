// DUB-202 and DUB-207, Jakub, 31 Dec and 1 Jan: what you hear in Record, where Preview starts, and typing Move take start.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { soundsIn } from "../../client/ui/src/features/record/clipSounds";
import { PartyRecord } from "../../client/ui/src/features/record/PartyRecord";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { PlayerPort, Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { blobs, box, bytes, lineSounds } from "./fakes/sounds";
import { recordAfterStill, retake } from "./fakes/still";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
  lines: [
    { id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." },
    { id: "b", character: "b", startMs: 20_000, endMs: 21_000, text: "Seal it." },
  ],
};

let frames: FrameRequestCallback[] = [];
let playing = new Set<HTMLMediaElement>();
beforeEach(() => {
  localStorage.clear();
  frames = [];
  playing = new Set();
  blobs();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { playing.add(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { playing.delete(this); });
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) { return !playing.has(this); });
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const video = () => document.querySelector("video") as HTMLVideoElement;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
/** What is heard now, and how loud. */
const heard = () => Object.fromEntries(([["video", "video"], ["take", "audio[data-take]"], ["background", "audio[data-part=background]"], ["voice", "audio[data-part=voice]"], ["others", "audio[data-part=others]"]] as const).flatMap(([name, at]) => {
  const el = document.querySelector<HTMLMediaElement>(at);
  return el && playing.has(el) && !el.muted ? [[name, el.volume]] : [];
}));
async function open({ take = false, voices = true } = {}) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  if (voices) {
    projects.voices.p = [{ line: "a", character: "v", fromMs: 10_500, toMs: 11_500, url: "voice://a", wave: new Uint8Array(50).fill(200) }];
    projects.lineSounds = async (_, line) => (line === "a" ? lineSounds() : new ArrayBuffer(0));
  }
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  if (take) takes.seed("p", "a", "recorded", 10_000);
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
  await waitFor(() => expect(document.querySelectorAll(".rec-ln")).toHaveLength(2));
  if (voices) await waitFor(() => expect(document.querySelectorAll("audio[data-part]")).toHaveLength(3));
  if (take) await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
  return takes;
}
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const cog = () => screen.getByRole("button", { name: "What you hear" });
const sliders = () => within(screen.getByRole("dialog", { name: "What you hear" })).getAllByRole("slider") as HTMLInputElement[];
const shown = () => sliders().map((s) => [s.getAttribute("aria-label"), s.getAttribute("aria-valuetext")]);
const set = (name: string, at: string) => fireEvent.change(screen.getByRole("slider", { name }), { target: { value: at } });
const VOICE = "Vela's original voice";

// Jakub, 1 Jan: "a little cog that opens the menu of what we hear and we should have sliders for everything instead of the
// slider for volume", and after trying it: "im thinking do 100-50-75%".
describe("What you hear", () => {
  it("the cog on the Original track opens a slider for each sound", async () => {
    await open();
    expect(screen.queryByRole("slider", { name: "Volume" })).toBeNull();
    expect(cog().closest("[data-track]")!.getAttribute("data-track")).toBe("original");
    expect(cog().querySelector("[data-icon]")!.getAttribute("data-icon")).toBe("settings");
    fireEvent.click(cog());
    expect(shown()).toEqual([["Background sound", "100%"], [VOICE, "50%"], ["Other voices", "75%"]]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect([screen.queryByRole("dialog"), document.activeElement]).toEqual([null, cog()]);
  });

  // "We also drop the menu in preview."
  it("Preview is one button, without a list", async () => {
    await open({ take: true });
    expect(document.querySelectorAll(".footer [aria-haspopup=menu], .footer [aria-haspopup=dialog]")).toHaveLength(0);
  });

  it("each sound is as loud as its slider, before the line and in it, while recording and in Preview", async () => {
    await open();
    const all = { background: 1, voice: 0.5, others: 0.75 };
    press(/^Record/);
    tick(8);
    expect(heard()).toEqual(all);
    tick(10); tick(10.8);
    expect(heard()).toEqual(all);
    tick(13);
    await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
    press(/^Preview/);
    tick(8); tick(10.8);
    expect(heard()).toEqual({ ...all, take: 1 });
  });

  it("a slider works while it plays, its speaker mutes only that sound, and both are remembered", async () => {
    await open();
    fireEvent.click(cog());
    press(/^Preview/);
    tick(8);
    set("Other voices", "0.8");
    tick(8.1);
    expect(heard()).toEqual({ background: 1, voice: 0.5, others: 0.8 });
    const mute = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: VOICE })).getByRole("button", { name }));
    mute("Mute");
    tick(8.2);
    expect(heard()).toEqual({ background: 1, others: 0.8 });
    // Jakub, 31 Dec: "clicking on the speaker icon should mute/unmute it".
    mute("Unmute");
    tick(8.3);
    expect(heard()).toEqual({ background: 1, voice: 0.5, others: 0.8 });
    mute("Mute");
    cleanup();
    await open();
    fireEvent.click(cog());
    expect(shown()).toEqual([["Background sound", "100%"], [VOICE, "0%"], ["Other voices", "80%"]]);
  });

  // Jakub, 1 Jan: "i think revert buttons are missing".
  it("each slider has Use default, off while it's there already", async () => {
    await open();
    fireEvent.click(cog());
    const names = ["Background sound", VOICE, "Other voices"];
    const back = (name: string) => within(screen.getByRole("group", { name })).getByRole("button", { name: "Use default" }) as HTMLButtonElement;
    expect(names.map((n) => back(n).disabled)).toEqual([true, true, true]);
    names.forEach((n) => set(n, "0.9"));
    expect(names.map((n) => back(n).disabled)).toEqual([false, false, false]);
    fireEvent.click(back(VOICE));
    expect(shown()).toEqual([["Background sound", "90%"], [VOICE, "50%"], ["Other voices", "90%"]]);
    names.forEach((n) => fireEvent.click(back(n)));
    // Not kept, so a default changed later reaches them.
    expect(localStorage).toHaveLength(0);
    expect(shown()).toEqual([["Background sound", "100%"], [VOICE, "50%"], ["Other voices", "75%"]]);
  });

  // 70 ms ahead: that is how long a sound takes to begin (DUB-213).
  it("asks for the line's sounds from where it plays to where Preview ends, and plays them in step", async () => {
    const asked: unknown[] = [];
    const projects = Object.assign(new FakeProjects(), { rows: [PILOT], scripts: { p: SCRIPT }, lineSounds: async (...a: unknown[]) => { asked.push(a); return lineSounds(); } });
    const takes = new FakeTakes();
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
    await waitFor(() => expect(document.querySelectorAll("audio[data-part]")).toHaveLength(3));
    expect(asked).toEqual([["p", "a", 7_000, 15_500]]);
    press(/^Preview/);
    tick(8.5);
    expect([...document.querySelectorAll<HTMLAudioElement>("audio[data-part]")].map((a) => a.currentTime)).toEqual([1.57, 1.57, 1.57]);
  });

  it("a line whose voices aren't split has one slider for the whole sound, 15 dB down under your take", async () => {
    await open({ take: true, voices: false });
    fireEvent.click(cog());
    expect(shown()).toEqual([["Original sound", "100%"]]);
    set("Original sound", "0.5");
    press(/^Preview/);
    tick(8);
    expect(heard()).toEqual({ video: 0.5 });
    tick(10.8);
    expect([heard().take, heard().video.toFixed(3)]).toEqual([1, "0.089"]);
  });

  it("without a take, one that isn't split plays in full", async () => {
    await open({ voices: false });
    press(/^Preview/);
    tick(8); tick(10.8);
    expect(heard()).toEqual({ video: 1 });
  });

  it("starts without the character on an iPhone, which plays every sound in full", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "volume", "get").mockReturnValue(1);
    vi.spyOn(HTMLMediaElement.prototype, "volume", "set").mockImplementation(() => {});
    await open();
    fireEvent.click(cog());
    expect(shown()[1]).toEqual([VOICE, "0%"]);
  });

  it("Leave for later is right before Next line", async () => {
    await open({ take: true });
    const names = [...document.querySelectorAll(".footer button")].map((b) => b.textContent);
    expect(names.findIndex((n) => /^Next line/.test(n!)) - names.findIndex((n) => /^Leave for later/.test(n!))).toBe(1);
  });
});

describe("Where Preview starts", () => {
  // "if i place playhead and then press play i wanna start from that spot not the beginning (after that you can start from beginning)"
  it("at the playhead put on the tracks, then from the beginning again", async () => {
    await open({ take: true });
    const area = document.querySelector('[data-track="original"] .ar') as HTMLElement;
    vi.spyOn(area, "getBoundingClientRect").mockReturnValue({ left: 0, width: 600, right: 600, top: 0, bottom: 44, height: 44, x: 0, y: 0, toJSON: () => ({}) });
    // The tracks show 7 to 13 s.
    fireEvent(area, new MouseEvent("pointerdown", { bubbles: true, clientX: 400 }));
    press(/^Preview/);
    expect(video().currentTime).toBe(11);
    tick(11.1);
    expect(heard()).toEqual({ take: 1, background: 1, voice: 0.5, others: 0.75 });
    expect((document.querySelector("audio[data-take]") as HTMLAudioElement).currentTime).toBeCloseTo(1.17, 5);
    press(/^Stop/);
    press(/^Preview/);
    expect(video().currentTime).toBe(7);
    press(/^Stop/);
    // Record always counts down.
    fireEvent(area, new MouseEvent("pointerdown", { bubbles: true, clientX: 400 }));
    fireEvent.click(await retake());
    expect(video().currentTime).toBe(7);
  });
});

describe("Move take start", () => {
  // "you should be able to enter dub start manually too."
  it("can be typed, earlier too, up to 2 s; then the screen's keys work again", async () => {
    const takes = await open({ take: true });
    const field = () => screen.getByRole("textbox", { name: "Move take start" }) as HTMLInputElement;
    const type = (text: string) => { field().focus(); fireEvent.change(field(), { target: { value: text } }); fireEvent.keyDown(field(), { key: "Enter" }); };
    type("-0,35");
    await waitFor(() => expect(field().value).toBe("−0.35 s"));
    expect(document.activeElement).toBe(document.body);
    type("0.123");
    await waitFor(() => expect(field().value).toBe("+0.12 s"));
    type("-9");
    await waitFor(() => expect(field().value).toBe("−2.00 s"));
    type("soon");
    expect(field().value).toBe("−2.00 s");
    expect(takes.calls.filter((c) => c.startsWith("move"))).toEqual(["move a -350", "move a 120", "move a -2000"]);
  });
});

const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

describe("A player's clip", () => {
  const whole = bytes(box("ftyp", "x"), box("mdat", "picture"), [...new Uint8Array(lineSounds())]);

  it("has the three sounds after its video; one from an older host or cut off has none", () => {
    const sounds = soundsIn(whole)!;
    expect([text(sounds.voice), text(sounds.others), text(sounds.background)]).toEqual(["voice", "others", "background"]);
    // DUB-202's hosts sent everyone but the character as one sound, 0.
    expect(soundsIn(bytes(box("uuid", "letsdubit-sounds\0scene"), box("uuid", "letsdubit-sounds\x01voice")))).toBeNull();
    expect(soundsIn(bytes(box("ftyp", "x"), box("uuid", "somebody-elses-box")))).toBeNull();
    expect(soundsIn(whole.slice(0, -1))).toBeNull();
    expect(soundsIn(new ArrayBuffer(3))).toBeNull();
  });

  it("gives players the same sliders, in the clip's own time", async () => {
    const { gone } = blobs();
    vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => whole.slice(0) }));
    const player = { clips: async () => [{ line: { ...SCRIPT.lines[0], character: "Vela" }, leadMs: 2_000, url: "clip.mp4", voice: [] }] } as unknown as PlayerPort;
    render(<PartyRecord player={player} roles={[{ name: "Vela", colour: "#8B5CF6", lines: 1, playedBy: "Ola", kept: 0 }]} takes={new PartyTakes([], () => {})} code="ABC-234" mic={new FakeMic("allowed")} deviceId={null} onDone={() => {}} />);
    await waitFor(() => expect(document.querySelectorAll("audio[data-part]")).toHaveLength(3));
    fireEvent.click(cog());
    expect(shown().map(([name]) => name)).toEqual(["Background sound", VOICE, "Other voices"]);
    press(/^Preview/);
    // The clip starts 2 s before the line.
    tick(2.5);
    expect([heard(), document.querySelector<HTMLAudioElement>("audio[data-part=voice]")!.currentTime]).toEqual([{ background: 1, voice: 0.5, others: 0.75 }, 2.57]);
    press(/^Stop/);
    // Its first second of countdown is on the still first frame, with nothing playing.
    recordAfterStill(screen.getByRole("button", { name: /^Record/ }));
    tick(2.1); tick(2.5);
    expect(heard()).toEqual({ background: 1, voice: 0.5, others: 0.75 });
    cleanup();
    expect(gone).toHaveLength(3);
  });
});
