// DUB-132. Jakub, 25 Dec: "when I joined on laptop and connected jack headphones (without mic) I couldn't use default's
// laptop microphone (different device)".
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project } from "../../client/ui/src/ports";
import { browser, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";

const LAPTOP = { id: "laptop", label: "Laptop microphone" };
const JACK = { id: "jack", label: "Headphone jack" };
const picker = () => screen.getByLabelText("Microphone");
const SILENT = /No sound from this microphone/;

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Headphones plugged in while the microphone is on", () => {
  it("Join a party: the list follows, and the laptop's microphone can be picked", async () => {
    const b = browser("KXR-428");
    b.mic.list = [LAPTOP];
    render(<App platform={b.platform} />);
    await waitFor(() => expect(optionsOf(picker)).toEqual(["Default microphone", "Laptop microphone"]));
    await act(async () => b.mic.plug([LAPTOP, JACK]));
    expect(optionsOf(picker)).toEqual(["Default microphone", "Laptop microphone", "Headphone jack"]);
    await choose(picker, "laptop");
    await waitFor(() => expect(b.mic.opened.at(-1)).toBe("laptop"));
    await act(async () => b.mic.plug([LAPTOP]));
    expect(optionsOf(picker)).toEqual(["Default microphone", "Laptop microphone"]);
  });

  it("Record: the list follows, without opening the microphone again", async () => {
    const project: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
    const projects = new FakeProjects();
    projects.rows = [project];
    projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold." }] };
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    const mic = new FakeMic("allowed", [LAPTOP]);
    const r = render(<RecordScreen project={project} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}} />);
    await waitFor(() => expect(optionsOf(picker)).toHaveLength(2));
    await act(async () => mic.plug([LAPTOP, JACK]));
    expect(optionsOf(picker)).toEqual(["Default microphone", "Laptop microphone", "Headphone jack"]);
    expect(mic.opened).toEqual([null]);
    r.unmount();
    expect(mic.changed.size).toBe(0);
  });

  it("a microphone that gives nothing says so, until it does", async () => {
    const b = browser("KXR-428");
    b.mic.list = [LAPTOP, JACK];
    render(<App platform={b.platform} />);
    await waitFor(() => expect(optionsOf(picker)).toHaveLength(3));
    expect(screen.queryByText(SILENT)).toBeNull();
    act(() => b.mic.level!(0, 0, true));
    expect(screen.getByText(SILENT).textContent).toBe("No sound from this microphone. Pick another one, or check that it isn't muted.");
    await act(async () => b.mic.plug([LAPTOP]));
    expect(screen.getByText(SILENT).textContent).toBe("No sound from this microphone. Is it muted?");
    act(() => b.mic.level!(0.2, 0.2, false));
    expect(screen.queryByText(SILENT)).toBeNull();
  });

  it("the list is read again then, on a system that doesn't say one was plugged in", async () => {
    const b = browser("KXR-428");
    b.mic.list = [LAPTOP];
    render(<App platform={b.platform} />);
    await waitFor(() => expect(optionsOf(picker)).toHaveLength(2));
    b.mic.list = [LAPTOP, JACK];
    await act(async () => b.mic.level!(0, 0, true));
    expect(optionsOf(picker)).toHaveLength(3);
  });
});

describe("The browser's microphone", () => {
  let sound = 0;
  let state = "running";
  let now = 0;
  const media = Object.assign(new EventTarget(), {
    getUserMedia: async () => ({ getTracks: () => [{ readyState: "live", stop() {} }] }),
    enumerateDevices: async () => [],
  });
  beforeEach(() => {
    sound = 0; state = "running"; now = 0;
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(performance, "now").mockImplementation(() => now);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: media });
    vi.stubGlobal("AudioContext", class {
      get state() { return state; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData(a: Float32Array) { a.fill(sound); } }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    });
  });
  const at = (ms: number) => { now = ms; const all = frames; frames = []; all.forEach((f) => f(ms)); };

  it("is silent after 3 s of nothing, not in a quiet room or before the browser lets sound through", async () => {
    const heard: boolean[] = [];
    const m = browserMic();
    await m.open(null, (_l, _p, silent) => heard.push(!!silent));
    at(2_900);
    expect(heard.at(-1)).toBe(false);
    at(3_000);
    expect(heard.at(-1)).toBe(true);
    sound = 0.003;
    at(3_100);
    expect(heard.at(-1)).toBe(false);
    sound = 0; state = "suspended";
    at(9_000);
    expect(heard.at(-1)).toBe(false);
    m.close();
  });

  it("says when one is plugged in or out, until it's told to stop", () => {
    const changed = vi.fn();
    const off = browserMic().onDevices(changed);
    media.dispatchEvent(new Event("devicechange"));
    expect(changed).toHaveBeenCalledTimes(1);
    off();
    media.dispatchEvent(new Event("devicechange"));
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
