// DUB-213, findings S2 to S17 of the bug hunt of 1 January: takes that were cut off or came early or late.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { webAudioTape, type Record } from "../../client/ui/src/adapters/webaudio/tape";
import { follow, stands, starts } from "../../client/ui/src/features/record/beside";
import { placed, VideoClock } from "../../client/ui/src/features/record/timing";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Recording, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

let clock = 0;
/** Moves the page's clock. */
const pass = (ms: number) => { clock += ms; };
beforeEach(() => { clock = 10_000; localStorage.clear(); vi.spyOn(performance, "now").mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("The recorder", () => {
  const RATE = 1000;
  let port: { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: null): void };
  const audio = { sampleRate: RATE, currentTime: 0, audioWorklet: { addModule: async () => {} } };
  /** What the microphone gives, a sample each ms: `at` on the audio's clock, which began at 10 s of the page's. */
  const hear = (at: number, ...samples: number[]) => { audio.currentTime = (at + samples.length) / 1000; clock = 10_000 + at + samples.length; port.onmessage!({ data: { at, samples: new Float32Array(samples) } }); };
  let record: Record;
  beforeEach(async () => {
    audio.currentTime = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL() {} }));
    vi.stubGlobal("AudioWorkletNode", class { port = (port = { onmessage: null, postMessage() { queueMicrotask(() => this.onmessage?.({ data: null })); } }); });
    record = await webAudioTape(audio as unknown as AudioContext, { connect() {} } as unknown as AudioNode);
  });
  const sound = (r: Recording) => [...r.samples].map((v) => Math.round(v * 10) / 10);

  it("S2. keeps the time the microphone gave nothing, as silence", async () => {
    const heard = new Promise<Recording>((done) => {
      const r = record((s) => done(s as Recording));
      hear(0, 0.1, 0.2);
      hear(5, 0.3);
      r.stop();
    });
    expect(sound(await heard)).toEqual([0.1, 0.2, 0, 0, 0, 0.3]);
  });

  it("S13. goes back to before it was started, and says when it began", async () => {
    hear(0, 0.1, 0.2, 0.3, 0.4);
    const heard = new Promise<Recording>((done) => {
      const r = record((s) => done(s as Recording), 10_002);
      hear(4, 0.5);
      r.stop();
    });
    const r = await heard;
    expect([sound(r), r.fromMs]).toEqual([[0.3, 0.4, 0.5], 10_002]);
  });

  it("S17. goes on for a moment after Stop", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let got: Recording | null = null;
    const r = record((s) => { got = s as Recording; });
    hear(0, 0.1);
    r.stop(150);
    expect(r.recording()).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    hear(1, 0.2);
    expect(got).toBeNull();
    await vi.advanceTimersByTimeAsync(60);
    expect(sound(got!)).toEqual([0.1, 0.2]);
  });
});

describe("The microphone", () => {
  let opened = 0;
  beforeEach(() => {
    opened = 0;
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    vi.stubGlobal("AudioContext", class {
      state = "running"; sampleRate = 48_000; currentTime = 0;
      audioWorklet = { addModule: async () => {} };
      resume() {} close() {}
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData() {} }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    });
    vi.stubGlobal("AudioWorkletNode", class { port = { postMessage() {} }; });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL() {} }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => { opened++; return { getTracks: () => [{ stop() {} }] }; }, enumerateDevices: async () => [] } });
  });
  const open = async (agent: string) => { vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent); const mic = browserMic(); await mic.open(null, () => {}); return mic; };

  it("S5. is opened anew for each take in the Linux app, whose sound comes later and later, and only there", async () => {
    const mic = await open("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15");
    expect(await mic.hold(true)).toBe("allowed");
    expect(opened).toBe(2);
    mic.close();
    const other = await open("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36");
    expect([other.hold(true), opened]).toEqual([null, 3]);
    other.close();
  });
});

describe("Where a take belongs", () => {
  /** The video as `late` ms behind the page from 1 s on, asked 60 times a second. */
  const play = (v: VideoClock, late: number, from: number, to: number) => { for (let ms = from; ms < to; ms += 16) v.see(ms, 1_000 + ms + late); };

  it("S9. is known from many looks at the video, not from the first one, which can be wrong", () => {
    const v = new VideoClock();
    // It says it has begun 70 ms before it has.
    for (let ms = 0; ms < 400; ms += 16) v.see(ms, 930 + ms);
    expect(v.zero()).toBeNull();
    play(v, 0, 400, 2_000);
    v.see(2_016, 3_050);
    expect(v.zero()).toBe(1_000);
  });

  it("S8. a video that stopped by itself is seen, with where it stood", () => {
    const v = new VideoClock();
    play(v, 0, 0, 2_000);
    for (let page = 3_000; page < 3_900; page += 16) v.see(1_984, page);
    expect(v.stoodAt(3_900)).toBeNull();
    for (let page = 3_900; page < 4_100; page += 16) v.see(1_984, page);
    expect(v.stoodAt(4_100)).toBe(1_984);
  });

  // On the MacBook, Safari's engine cut most takes at phone size (2 Jan): its clock stood for 473 ms and went on from there.
  it("S8. a video that waits for a moment and goes on hasn't stopped, and its wait is known", () => {
    const v = new VideoClock();
    play(v, 0, 0, 2_000);
    for (let page = 3_000; page < 3_464; page += 16) { v.see(1_984, page); expect(v.stoodAt(page)).toBeNull(); }
    play(v, 464, 2_000, 4_000);
    expect(v.stoodAt(5_464)).toBeNull();
    expect(v.waits).toEqual([{ ms: 1_984, forMs: 464 }]);
    expect(v.zero()).toBe(1_000);
  });

  it("S8. a clock that stands for a moment and catches up didn't wait", () => {
    const v = new VideoClock();
    play(v, 0, 0, 2_000);
    for (let page = 3_000; page < 3_256; page += 16) v.see(1_984, page);
    play(v, 0, 2_256, 4_000);
    expect(v.waits).toEqual([]);
  });

  it("S8. the sound of a wait is left out, and what's said after it is in its place", () => {
    // The sample says at which ms of the recording it was said; it began at 4 s of the video.
    const rec = { rate: 1_000, samples: Float32Array.from({ length: 5_000 }, (_, i) => i), fromMs: 5_000 };
    const take = placed(rec, 1_000, { startMs: 5_000 }, 7_000, [{ ms: 1_000, forMs: 0 }, { ms: 6_000, forMs: 400 }]);
    expect([take.startMs, take.rec.samples.length]).toEqual([4_500, 2_500]);
    expect([0, 1_499, 1_510, 2_499].map((i) => take.rec.samples[i])).toEqual([500, 1_999, 2_410, 3_399]);
    // No jump where the two sides meet.
    expect(take.rec.samples[1_500]).toBe(2_000);
    // A wait before the line moves the whole take.
    const later = placed(rec, 1_000, { startMs: 5_000 }, 7_000, [{ ms: 3_000, forMs: 300 }]);
    expect([later.startMs, later.rec.samples[0]]).toEqual([4_500, 800]);
  });

  // A slow computer ended takes that went on.
  it("S8. a video that falls behind but moves hasn't stopped", () => {
    const v = new VideoClock();
    play(v, 0, 0, 2_000);
    for (let ms = 2_000; ms < 3_000; ms += 16) {
      const page = 3_000 + (ms - 2_000) * 3;
      v.see(ms, page);
      expect(v.stoodAt(page)).toBeNull();
    }
  });

  it("S13 and S17. half a second before the line is the take's, and nothing after its end", () => {
    const rec: Recording = { rate: 1000, samples: Float32Array.from({ length: 5_000 }, (_, i) => i), fromMs: 1_000 };
    // The project's start was at 500 of the page: the recording begins 0.5 s into it.
    const t = placed(rec, 500, { startMs: 2_000 }, 4_150);
    expect([t.startMs, t.rec.samples[0], t.rec.samples.length]).toEqual([1_500, 1_000, 2_650]);
    // A line at the very start has nothing before it.
    expect(placed(rec, 1_200, { startMs: 0 }, 1_000)).toMatchObject({ startMs: 0, rec: { samples: { 0: 200, length: 1_000 } } });
  });
});

/** An element whose time a test sets. */
function element<T extends HTMLMediaElement>(tag: "video" | "audio", duration = NaN) {
  const on = { playing: false, seeking: false, puts: [] as number[], time: 0 };
  const el = document.createElement(tag) as T;
  Object.defineProperties(el, {
    duration: { get: () => duration }, paused: { get: () => !on.playing }, seeking: { get: () => on.seeking },
    currentTime: { get: () => on.time, set: (s: number) => { on.time = s; on.puts.push(Math.round(s * 1000)); } },
    play: { value: async () => { on.playing = true; } }, pause: { value: () => { on.playing = false; } },
  });
  return { el, on };
}

describe("Sounds beside the video", () => {
  it("S6. begin as much ahead as they come late, and learn how much that is", () => {
    const { el, on } = element<HTMLAudioElement>("audio", 10);
    follow(el, 1_000);
    expect(on.puts).toEqual([1_070]);
    // It took 100 ms longer than that.
    pass(260); on.time = 1.16; follow(el, 1_260);
    expect(on.puts.at(-1)).toBe(1_430);
    pass(260); on.time = 1.52; follow(el, 1_520);
    expect(on.puts).toHaveLength(2);
    el.pause();
    follow(el, 3_000);
    expect(on.puts.at(-1)).toBe(3_170);
  });

  it("S12. are put right from 40 ms on", () => {
    const { el, on } = element<HTMLAudioElement>("audio", 10);
    follow(el, 1_000);
    pass(300); on.time = 1.3; follow(el, 1_300);
    pass(300); on.time = 1.56; follow(el, 1_600);
    expect(on.puts).toHaveLength(1);
    on.time = 1.55; follow(el, 1_600);
    expect(on.puts).toHaveLength(2);
  });

  it("S7 and S16. wait while the video jumps, hasn't begun to move, or stopped by itself", () => {
    const { el, on } = element<HTMLVideoElement>("video");
    starts(el);
    expect(stands(el)).toBe(true);
    pass(16); on.time = 0.02;
    expect(stands(el)).toBe(false);
    pass(100);
    expect(stands(el)).toBe(false);
    pass(100);
    expect(stands(el)).toBe(true);
    pass(16); on.time = 0.04;
    expect(stands(el)).toBe(false);
    on.seeking = true; on.time = 5;
    expect(stands(el)).toBe(true);
    on.seeking = false;
    expect(stands(el)).toBe(true);
    pass(16); on.time = 5.02;
    expect(stands(el)).toBe(false);
  });
});

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 5_000, endMs: 7_000, text: "Hold the course." }, { id: "b", character: "v", startMs: 15_000, endMs: 16_000, text: "Aye." }],
};
describe("Record", () => {
  let frames: FrameRequestCallback[] = [], playing = new Set<HTMLMediaElement>();
  beforeEach(() => {
    frames = []; playing = new Set();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) { playing.add(this); });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { playing.delete(this); });
    vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) { return !playing.has(this); });
  });
  const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
  const frame = (s: number) => act(() => { pass(s * 1000 - video().currentTime * 1000); video().currentTime = s; const now = frames; frames = []; for (const f of now) f(0); });
  /** Plays on, frame by frame. */
  const play = (from: number, to: number) => { for (let s = from; s <= to; s += 0.04) frame(s); };
  const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
  async function open(takes = new FakeTakes()) {
    const projects = new FakeProjects(), mic = new FakeMic();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    takes.lines.p = SCRIPT.lines;
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} />);
    await waitFor(() => expect(button(/^(Record|Retake)/).disabled).toBe(false));
    return { takes, mic };
  }

  it("S9, S13 and S17. saves the take where it was said, with the half second before the line", async () => {
    const { takes, mic } = await open();
    fireEvent.click(button(/^Record/));
    const zero = clock - 2_000;
    play(2.04, 5.05);
    expect(Math.round(mic.since[0]! - zero)).toBeLessThanOrEqual(4_540);
    // It began 700 ms before the line, and is longer than it.
    mic.fromMs = zero + 4_300;
    mic.takeS = 6;
    play(5.1, 8.05);
    await waitFor(() => expect(takes.saved).toHaveLength(1));
    const { startMs, recording } = takes.saved[0];
    expect([startMs, Math.round((recording.samples.length / 48_000) * 1000)]).toEqual([4_500, 3_650]);
  });

  it("S8. a video that stops by itself ends the take there, and Record says so", async () => {
    const { takes, mic } = await open();
    fireEvent.click(button(/^Record/));
    const zero = clock - 2_000;
    play(2.04, 6);
    mic.fromMs = zero + 4_300;
    mic.takeS = 6;
    const at = video().currentTime;
    for (let i = 0; i < 70; i++) { pass(16); frame(at); }
    await waitFor(() => expect(takes.saved).toHaveLength(1));
    const { startMs, recording } = takes.saved[0];
    expect(Math.abs(startMs + (recording.samples.length / 48) - at * 1000)).toBeLessThan(2);
    expect((await screen.findByRole("alert")).textContent).toBe("The video stopped, so your take ended there.");
  });

  it("S8. a video that waits for a moment doesn't end the take, whose rest is in its place", async () => {
    const { takes, mic } = await open();
    fireEvent.click(button(/^Record/));
    const zero = clock - 2_000;
    play(2.04, 6);
    mic.fromMs = zero + 4_300;
    mic.takeS = 6;
    const at = video().currentTime;
    for (let i = 0; i < 29; i++) { pass(16); frame(at); }
    play(at + 0.04, 8.05);
    await waitFor(() => expect(takes.saved).toHaveLength(1));
    const { startMs, recording } = takes.saved[0];
    expect([startMs, Math.round(recording.samples.length / 48)]).toEqual([4_500, 3_650]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("S10. going to another line while a take is saved leaves that line's countdown alone", async () => {
    const { takes, mic } = await open();
    let done = (_: Recording) => {};
    mic.stopTake = () => new Promise((r) => { done = r; });
    fireEvent.click(button(/^Record/));
    play(2.04, 6);
    fireEvent.click(button(/^Stop/));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Your lines" })).getByRole("button", { name: /Aye/ }));
    fireEvent.click(button(/^Record/));
    frame(12.5);
    expect(screen.getByRole("timer")).toBeTruthy();
    await act(async () => done({ rate: 48_000, samples: new Float32Array(48_000).fill(0.2) }));
    expect(takes.saved.map((t) => t.line)).toEqual(["a"]);
    expect([!!screen.queryByRole("timer"), video().currentTime]).toEqual([true, 12.5]);
  });

  it("S14. Preview goes on to the end of a take that was moved later, also after the video's", async () => {
    const takes = new FakeTakes();
    takes.seed("p", "a", "recorded", 5_000, 2_000);
    await open(takes);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Your lines" })).getByRole("button", { name: /Hold/ }));
    const take = await waitFor(() => { const a = document.querySelector<HTMLAudioElement>("audio[data-take]")!; expect(a).toBeTruthy(); return a; });
    Object.defineProperty(take, "duration", { configurable: true, value: 3 });
    fireEvent.click(button(/^Preview/));
    frame(2.1); frame(7.5);
    expect(playing.has(take)).toBe(true);
    // The line's own preview was over at 8.5 s.
    frame(9);
    expect([playing.has(take), !!button(/^Stop/)]).toEqual([true, true]);
    Object.defineProperty(video(), "ended", { configurable: true, value: true });
    frame(9.2);
    expect(playing.has(take)).toBe(true);
    playing.delete(take);
    frame(9.2);
    expect(button(/^Preview/).disabled).toBe(false);
  });
});
