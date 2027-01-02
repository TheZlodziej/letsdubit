// DUB-92. Jakub, 23 Dec: "do not use microphone when not focused (app not focused or site not open/focused)".
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import { useMic } from "../../client/ui/src/features/player";
import type { MicState, Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

let focused = true;
let hidden = false;
const settle = () => new Promise((r) => setTimeout(r, 0));
const leave = async () => { focused = false; window.dispatchEvent(new Event("blur")); await settle(); };
const comeBack = async () => { focused = true; hidden = false; window.dispatchEvent(new Event("focus")); await settle(); };

/** The microphones turned on and off, as the system's icon would show them. */
let on: string[] = [];
let asked = 0;
let answer: (() => Promise<void>) | null = null;
let fails: string | null = null;
let heard: string[] = [];
let audioClosed = false;
let closedWhileReading = false;

beforeEach(() => {
  focused = true; hidden = false; on = []; asked = 0; answer = null; fails = null; heard = []; audioClosed = false; closedWhileReading = false;
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.stubGlobal("AudioContext", class {
    state = "running";
    destination = "speakers";
    sampleRate = 48_000;
    constructor() { audioClosed = false; }
    resume() { return Promise.resolve(); }
    close() { audioClosed = true; return Promise.resolve(); }
    createAnalyser() { return { fftSize: 4, getFloatTimeDomainData: (b: Float32Array) => b.fill(0.1) }; }
    createGain() { return { connect(to: unknown) { this.to = to; }, disconnect() {}, to: null as unknown }; }
    createMediaStreamSource(s: { id: string }) { return { connect(to: { to?: unknown }) { if (to.to === "speakers") heard.push(s.id); }, disconnect() {} }; }
    async decodeAudioData() {
      await settle();
      closedWhileReading = audioClosed;
      return { length: 2, sampleRate: 48_000, numberOfChannels: 1, getChannelData: () => new Float32Array([0.5, 0.5]) };
    }
  });
  vi.stubGlobal("MediaRecorder", class {
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      setTimeout(() => { this.ondataavailable?.({ data: { size: 1 } as Blob }); this.onstop?.(); }, 0);
    }
  });
  vi.stubGlobal("Blob", class { arrayBuffer() { return Promise.resolve(new ArrayBuffer(8)); } });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:test" }));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async ({ audio }: { audio: { deviceId?: { exact: string } } }) => {
        asked++;
        const id = audio.deviceId?.exact ?? "default";
        await answer?.();
        if (fails) throw new DOMException("no", fails);
        on.push(id);
        return { id, getTracks: () => [{ stop() { on = on.filter((x) => x !== id); } }] };
      },
      enumerateDevices: async () => [],
    },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("The microphone while the app isn't focused (DUB-92)", () => {
  it("is let go when another window is in front, and the same one comes back on return", async () => {
    const levels: number[] = [];
    const back: MicState[] = [];
    const mic = browserMic();
    await mic.open("usb", (l) => levels.push(l), (s) => back.push(s));
    mic.monitor(true);
    expect(on).toEqual(["usb"]);
    await leave();
    expect(on).toEqual([]);
    expect(levels.at(-1)).toBe(0);
    await comeBack();
    expect(on).toEqual(["usb"]);
    expect(levels.at(-1)).toBeGreaterThan(0);
    expect(heard).toEqual(["usb", "usb"]);
    expect(back).toEqual(["allowed"]);
    mic.close();
  });

  it("is let go when the page is hidden", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(on).toEqual([]);
    mic.close();
  });

  it("asked for in the background, waits for the return", async () => {
    const mic = browserMic();
    await leave();
    let state: MicState | null = null;
    void mic.open(null, () => {}).then((s) => { state = s; });
    await settle();
    expect([asked, state]).toEqual([0, null]);
    await comeBack();
    expect([on, state]).toEqual([["default"], "allowed"]);
    mic.close();
  });

  it("the browser's own question takes the focus: no asking in a loop, on after the return", async () => {
    const mic = browserMic();
    answer = leave;
    const opened = mic.open(null, () => {});
    await settle(); await settle();
    expect([asked, on]).toEqual([1, []]);
    answer = null;
    await comeBack();
    expect(await opened).toBe("allowed");
    expect([asked, on]).toEqual([2, ["default"]]);
    mic.close();
  });

  it("closed while away, stays off on return", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    await leave();
    mic.close();
    await comeBack();
    expect(on).toEqual([]);
  });

  it("a take goes on without focus, is read whole, and then the microphone goes", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    expect(mic.hold(true)).toBeNull();
    await leave();
    expect(on).toEqual(["default"]);
    mic.startRecording();
    const rec = await mic.stopTake();
    expect(rec.samples).toHaveLength(2);
    expect(closedWhileReading).toBe(false);
    await settle();
    expect(on).toEqual([]);
    mic.close();
  });

  it("a countdown stopped while away lets it go", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    mic.hold(true);
    await leave();
    mic.hold(false);
    expect(on).toEqual([]);
    mic.close();
  });

  it("a Test mic recording goes on too, and one started right on return waits for the microphone", async () => {
    const mic = browserMic();
    await mic.open(null, () => {});
    mic.startRecording();
    await leave();
    expect(on).toEqual(["default"]);
    await mic.stopRecording();
    await settle();
    expect(on).toEqual([]);
    focused = true;
    window.dispatchEvent(new Event("focus"));
    mic.startRecording();
    await settle();
    await leave();
    expect(on).toEqual(["default"]);
    mic.close();
  });

  it("gone on return: the screen hears that it's missing", async () => {
    const mic = browserMic();
    const Shown = () => <p>{useMic(mic).state}</p>;
    render(<Shown />);
    await screen.findByText("allowed");
    await act(leave);
    fails = "NotFoundError";
    await act(comeBack);
    await screen.findByText("missing");
  });
});

describe("Recording while the app isn't focused (DUB-92)", () => {
  const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
  const SCRIPT: Script = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." }] };
  const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
  const clock = (s: number) => act(async () => { video().currentTime = s; fireEvent.timeUpdate(video()); });

  async function record() {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 10_000, endMs: 12_000 }];
    const mic = new FakeMic("allowed");
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} />);
    const button = await screen.findByRole("button", { name: /^Record/ });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    return { takes, mic, button };
  }

  it("holds the microphone from the countdown, and ends the take on time though a hidden page draws no frames", async () => {
    const { takes, mic, button } = await record();
    fireEvent.click(button);
    expect(mic.held).toBe(true);
    await clock(10.1);
    expect(mic.recording).toBe(true);
    await clock(13.1);
    expect(takes.saved).toHaveLength(1);
    expect([mic.recording, mic.held]).toEqual([false, false]);
  });

  it("a video stopped from outside ends the take and keeps it; in the countdown it calls it off", async () => {
    const { takes, mic, button } = await record();
    fireEvent.click(button);
    await act(async () => { fireEvent.pause(video()); });
    expect([mic.held, takes.saved.length]).toEqual([false, 0]);
    // Off for a moment after that (DUB-216).
    const again = await screen.findByRole("button", { name: /^Record/ }) as HTMLButtonElement;
    await waitFor(() => expect(again.disabled).toBe(false));
    fireEvent.click(again);
    await clock(10.1);
    await act(async () => { fireEvent.pause(video()); });
    expect([mic.held, takes.saved.length]).toEqual([false, 1]);
  });

  it("Record pressed right on return starts once the microphone is on", async () => {
    const { mic, button } = await record();
    let give = (_: MicState) => {};
    mic.turning = new Promise((r) => { give = r; });
    fireEvent.click(button);
    expect(screen.queryByRole("timer")).toBeNull();
    await act(async () => give("allowed"));
    expect(screen.queryByRole("timer")).not.toBeNull();
  });

  it("and says so when the microphone is gone", async () => {
    const { mic, button } = await record();
    mic.turning = Promise.resolve("missing");
    await act(async () => { fireEvent.click(button); });
    await screen.findByText(/No microphone was found/);
    expect(mic.held).toBe(false);
  });
});

// Jakub, 27 Dec, on a phone: "The microphone is in use all time instead of only when im recording. This makes preview go to
// the small speaker (as if i was on a call)".
describe("The microphone on a phone (DUB-197)", () => {
  async function opened(onLevel: (l: number) => void = () => {}) {
    const mic = browserMic();
    mic.onlyInUse(true);
    const state = await mic.open("usb", onLevel);
    return { mic, state };
  }

  it("is asked for once and let go at once, also by the next screen", async () => {
    const { mic, state } = await opened();
    expect([state, on, asked]).toEqual(["allowed", [], 1]);
    mic.close();
    expect(await mic.open("usb", () => {})).toBe("allowed");
    expect([on, asked]).toEqual([[], 1]);
    mic.close();
  });

  it("is on from Record until the take is read, and off again", async () => {
    const levels: number[] = [];
    const { mic } = await opened((l) => levels.push(l));
    expect(await mic.hold(true)).toBe("allowed");
    expect(on).toEqual(["usb"]);
    mic.startRecording();
    const rec = await mic.stopTake();
    expect(rec.samples.length).toBe(2);
    expect(closedWhileReading).toBe(false);
    expect(on).toEqual([]);
    expect(levels.at(-1)).toBe(0);
    // Again, and called off in the countdown.
    await mic.hold(true);
    expect(on).toEqual(["usb"]);
    void mic.hold(false);
    expect(on).toEqual([]);
    mic.close();
  });

  it("is on for Test mic, and off before it plays", async () => {
    const { mic } = await opened();
    mic.startRecording();
    await settle();
    expect(on).toEqual(["usb"]);
    await mic.stopRecording();
    expect(on).toEqual([]);
    // Stopped before it was on.
    mic.startRecording();
    const clip = await mic.stopRecording();
    await settle();
    expect([clip.seconds, on]).toEqual([0, []]);
    mic.close();
  });

  it("is on for Hear myself, but not while the page is left", async () => {
    const { mic } = await opened();
    mic.monitor(true);
    await settle();
    expect([on, heard]).toEqual([["usb"], ["usb"]]);
    await leave();
    expect(on).toEqual([]);
    await comeBack();
    expect(on).toEqual(["usb"]);
    mic.monitor(false);
    expect(on).toEqual([]);
    mic.close();
  });

  it("coming back to the page doesn't turn it on", async () => {
    const { mic } = await opened();
    await leave();
    await comeBack();
    expect([on, asked]).toEqual([[], 1]);
    mic.close();
  });

  it("blocked meanwhile, it says so and stays off once it's allowed again", async () => {
    const { mic } = await opened();
    fails = "NotAllowedError";
    expect(await mic.hold(true)).toBe("blocked");
    fails = null;
    expect(await mic.open("usb", () => {})).toBe("allowed");
    expect(on).toEqual([]);
    mic.close();
  });

  it("stays on once the window gets wide", async () => {
    const { mic } = await opened();
    mic.onlyInUse(false);
    await settle();
    expect(on).toEqual(["usb"]);
    mic.close();
  });
});
