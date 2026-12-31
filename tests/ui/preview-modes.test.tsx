// DUB-202, Jakub, 31 Dec: what Preview plays, where it starts, and typing Move take start.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { soundsIn } from "../../client/ui/src/features/record/clipSounds";
import { PartyRecord } from "../../client/ui/src/features/record/PartyRecord";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { PlayerPort, Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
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
const heard = () => Object.fromEntries(([["video", "video"], ["take", "audio[data-take]"], ["without", "audio[data-others]"], ["voice", "audio[data-voice]"]] as const).flatMap(([name, at]) => {
  const el = document.querySelector<HTMLMediaElement>(at);
  return el && playing.has(el) && !el.muted ? [[name, el.volume]] : [];
}));
async function open({ take = false, voices = true } = {}) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  if (voices) {
    projects.voices.p = [{ line: "a", character: "v", fromMs: 10_500, toMs: 11_500, url: "voice://a", wave: new Uint8Array(50).fill(200) }];
    projects.without = async () => "without://v";
  }
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  if (take) takes.seed("p", "a", "recorded", 10_000);
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
  await waitFor(() => expect(document.querySelectorAll(".rec-ln")).toHaveLength(2));
  if (voices) await waitFor(() => expect(document.querySelectorAll("audio[data-others], audio[data-voice]")).toHaveLength(2));
  if (take) await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
  return takes;
}
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const list = () => screen.getByRole("button", { name: /^What you hear/ });
const now = () => list().title;
const modes = () => { fireEvent.click(list()); return screen.getAllByRole("menuitemradio") as HTMLButtonElement[]; };
const pick = (name: string) => { modes(); fireEvent.click(screen.getByRole("menuitemradio", { name })); };

describe("What Preview plays", () => {
  it("without a take: the original video, or only the character; the rest needs your voice", async () => {
    await open();
    expect(now()).toBe("Original video");
    expect(modes().filter((m) => !m.disabled).map((m) => m.getAttribute("aria-label"))).toEqual(["Original video", "Original character only"]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Original video" }));
    press(/^Preview/);
    tick(10.8);
    expect(heard()).toEqual({ video: 1 });
  });

  // Jakub, 31 Dec: "both voices mode should be all voices [...] This should also be the default after recording".
  it("with a take: both voices, the whole scene with the original voice at 50%", async () => {
    await open({ take: true });
    expect(now()).toBe("Both voices");
    press(/^Preview/);
    tick(8);
    expect(heard()).toEqual({ video: 1 });
    tick(10.8);
    expect(heard()).toEqual({ take: 1, without: 1, voice: 0.5 });
  });

  it("Dubbed video plays your take over the scene without the character", async () => {
    await open({ take: true });
    pick("Dubbed video");
    press(/^Preview/);
    tick(8);
    expect(heard()).toEqual({ video: 1 });
    tick(10.8);
    expect(heard()).toEqual({ take: 1, without: 1 });
  });

  for (const [name, sounds] of [
    ["Original video", { video: 1 }], ["My voice only", { take: 1 }], ["Original character only", { voice: 1 }],
  ] as const) it(`${name} plays ${Object.keys(sounds).join(" and ")}`, async () => {
    await open({ take: true });
    pick(name);
    expect(now()).toBe(name);
    press(/^Preview/);
    tick(8); tick(10.8);
    expect(heard()).toEqual(sounds);
  });

  it("the character's voice is in step with the video, and silent before and after it's said", async () => {
    await open();
    pick("Original character only");
    press(/^Preview/);
    const voice = document.querySelector("audio[data-voice]") as HTMLAudioElement;
    Object.defineProperty(voice, "duration", { configurable: true, value: 1 });
    tick(10.2);
    expect(heard()).toEqual({});
    tick(10.9);
    expect([heard(), voice.currentTime.toFixed(3)]).toEqual([{ voice: 1 }, "0.400"]);
    tick(11.8);
    expect(heard()).toEqual({});
  });

  it("a recorded take switches to both voices, and Retake back to the original, whatever was picked", async () => {
    await open();
    pick("Original character only");
    press(/^Record/);
    tick(8); tick(10);
    tick(10.8);
    tick(13);
    await waitFor(() => expect(now()).toBe("Both voices"));
    pick("Dubbed video");
    await retake();
    expect(now()).toBe("Original video");
  });

  it("the picked mode stays on its line only", async () => {
    await open({ take: true });
    pick("My voice only");
    fireEvent.click(document.querySelectorAll(".rec-ln")[1]);
    expect(now()).toBe("Original video");
  });

  it("a line without a voice of its own plays the dubbed video, and has no modes with the original voice", async () => {
    await open({ take: true, voices: false });
    expect(now()).toBe("Dubbed video");
    expect(modes().filter((m) => m.disabled).map((m) => m.getAttribute("aria-label"))).toEqual(["Both voices", "Original character only"]);
  });

  it("a take played from Takes is heard, also with the original picked", async () => {
    const takes = await open({ take: true });
    await act(async () => { await takes.save("p", "a", 10_000, { rate: 10, samples: new Float32Array(10) }); });
    cleanup();
    render(<RecordScreen project={PILOT} projects={Object.assign(new FakeProjects(), { rows: [PILOT], scripts: { p: SCRIPT } })} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
    await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
    pick("Original video");
    press(/^Takes/);
    await act(async () => fireEvent.click(within(screen.getByRole("dialog", { name: "Takes" })).getByRole("button", { name: "Preview take 1" })));
    tick(10.8);
    expect(heard()).toHaveProperty("take", 1);
  });

  it("the list works with the keys, and Escape only closes it", async () => {
    await open({ take: true });
    modes();
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Both voices");
    const down = () => { fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }); return document.activeElement!.getAttribute("aria-label"); };
    expect([1, 2, 3, 4, 5, 6, 7].map(down)).toEqual(["Dubbed video", "Original video", "My voice only", "Original character only", "Mute", "Vela's original voice", "Both voices"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect([screen.queryByRole("menu"), screen.queryByRole("dialog"), document.activeElement]).toEqual([null, null, list()]);
  });

  it("Leave for later is right before Next line", async () => {
    await open({ take: true });
    const names = [...document.querySelectorAll(".footer button")].map((b) => b.textContent);
    expect(names.findIndex((n) => /^Next line/.test(n!)) - names.findIndex((n) => /^Leave for later/.test(n!))).toBe(1);
  });
});

describe("The original voice's slider", () => {
  const NAME = "Vela's original voice";
  const slider = () => { modes(); const s = within(screen.getByRole("menu")).getByRole("slider", { name: NAME }) as HTMLInputElement; return s; };
  const close = () => fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  const recording = () => { press(/^Record/); tick(8); const before = heard(); tick(10); tick(10.8); return [before, heard()]; };

  // Jakub, 1 Jan: "50% on default", and "We don't need 2 menus for that".
  it("is in the one list, and is how loud the character is while recording: 50% at first, the rest in full", async () => {
    await open();
    expect(slider().value).toBe("0.5");
    close();
    expect(document.querySelectorAll(".footer [aria-haspopup=menu]")).toHaveLength(1);
    expect(recording()).toEqual([{ video: 1 }, { without: 1, voice: 0.5 }]);
  });

  // "I want to be able to hear all characters and slider to mute just my character".
  it("mutes only the character, and that's remembered", async () => {
    await open();
    slider();
    fireEvent.click(within(screen.getByRole("group", { name: NAME })).getByRole("button", { name: "Mute" }));
    cleanup();
    await open();
    expect(recording()).toEqual([{ video: 1 }, { without: 1 }]);
  });

  it("sets Both voices too, also while it plays", async () => {
    await open({ take: true });
    fireEvent.change(slider(), { target: { value: "0.3" } });
    close();
    press(/^Preview/);
    tick(8); tick(10.8);
    expect(heard()).toEqual({ take: 1, without: 1, voice: 0.3 });
  });

  it("Volume still turns everything down together", async () => {
    await open();
    fireEvent.change(screen.getByRole("slider", { name: "Volume" }), { target: { value: "0.5" } });
    expect(recording()).toEqual([{ video: 0.5 }, { without: 0.5, voice: 0.25 }]);
  });

  it("isn't there for a line without a voice of its own, which is turned down as a whole", async () => {
    await open({ voices: false });
    modes();
    expect(within(screen.getByRole("menu")).queryByRole("slider")).toBeNull();
    close();
    const [before, line] = recording();
    expect([before, line.video.toFixed(3)]).toEqual([{ video: 1 }, "0.178"]);
  });

  it("starts muted on an iPhone, which plays every sound in full", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "volume", "get").mockReturnValue(1);
    vi.spyOn(HTMLMediaElement.prototype, "volume", "set").mockImplementation(() => {});
    await open();
    expect(slider().value).toBe("0");
  });
});

describe("The speaker by the volume", () => {
  // Jakub, 31 Dec: "clicking on the speaker icon should mute/unmute it".
  it("mutes everything, and brings back the volume from before", async () => {
    await open();
    const slider = screen.getByRole("slider", { name: "Volume" }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "0.6" } });
    press(/^Preview/);
    tick(8);
    expect(heard()).toEqual({ video: 0.6 });
    press(/^Mute$/);
    tick(8.1);
    expect([heard(), slider.value]).toEqual([{}, "0"]);
    press(/^Unmute$/);
    tick(8.2);
    expect([heard(), slider.value]).toEqual([{ video: 0.6 }, "0.6"]);
    // Turned down to nothing with the slider: all of it.
    fireEvent.change(slider, { target: { value: "0" } });
    press(/^Unmute$/);
    expect(slider.value).toBe("1");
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
    expect(heard()).toEqual({ take: 1, without: 1, voice: 0.5 });
    expect((document.querySelector("audio[data-take]") as HTMLAudioElement).currentTime).toBeCloseTo(1.1, 5);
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

/** An MP4 box. */
const box = (name: string, body: string) => { const b = new TextEncoder().encode(`0000${name}${body}`); new DataView(b.buffer).setUint32(0, b.length); return [...b]; };
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

describe("A player's clip", () => {
  const whole = Uint8Array.from([...box("ftyp", "x"), ...box("mdat", "picture"), ...box("uuid", "letsdubit-sounds\0scene"), ...box("uuid", "letsdubit-sounds\x01voice")]);

  it("has the two sounds after its video; one from an older host or cut off has none", () => {
    const sounds = soundsIn(whole.buffer)!;
    expect([text(sounds.without), text(sounds.voice)]).toEqual(["scene", "voice"]);
    expect(soundsIn(Uint8Array.from([...box("ftyp", "x"), ...box("uuid", "somebody-elses-box")]).buffer)).toBeNull();
    expect(soundsIn(whole.slice(0, -1).buffer)).toBeNull();
    expect(soundsIn(new ArrayBuffer(3))).toBeNull();
  });

  it("gives players every mode, in the clip's own time", async () => {
    vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => whole.buffer.slice(0) }));
    let n = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => `blob:${n++}`, revokeObjectURL: () => {} }));
    const player = { clips: async () => [{ line: { ...SCRIPT.lines[0], character: "Vela" }, leadMs: 2_000, url: "clip.mp4", voice: [] }] } as unknown as PlayerPort;
    render(<PartyRecord player={player} roles={[{ name: "Vela", colour: "#8B5CF6", lines: 1, playedBy: "Ola", kept: 0 }]} takes={new PartyTakes([], () => {})} code="ABC-234" mic={new FakeMic("allowed")} deviceId={null} onDone={() => {}} />);
    await waitFor(() => expect(document.querySelectorAll("audio[data-others], audio[data-voice]")).toHaveLength(2));
    pick("Original character only");
    press(/^Preview/);
    // The clip starts 2 s before the line.
    tick(2.5);
    expect([heard(), (document.querySelector("audio[data-voice]") as HTMLAudioElement).currentTime]).toEqual([{ voice: 1 }, 2.5]);
    press(/^Stop/);
    // Its first second of countdown is on the still first frame, with nothing playing.
    recordAfterStill(screen.getByRole("button", { name: /^Record/ }));
    tick(2.1); tick(2.5);
    expect(heard()).toEqual({ without: 1, voice: 0.5 });
  });
});
