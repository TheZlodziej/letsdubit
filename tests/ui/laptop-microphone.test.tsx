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
});

describe("The browser's microphone", () => {
  let now = 0;
  const media = Object.assign(new EventTarget(), {
    getUserMedia: async () => ({ getTracks: () => [{ readyState: "live", stop() {} }] }),
    enumerateDevices: async () => [],
  });
  beforeEach(() => {
    now = 0;
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(performance, "now").mockImplementation(() => now);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: media });
    vi.stubGlobal("AudioContext", class {
      state = "running";
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData(a: Float32Array) { a.fill(0); } }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    });
  });
  const at = (ms: number) => { now = ms; const all = frames; frames = []; all.forEach((f) => f(ms)); };

  // Jakub, 25 Dec: "I don't like this 'No sound' thingy on microphone select. Remove that one."
  it("one that gives no sound has a flat level and no note", async () => {
    const b = browser("KXR-428");
    b.platform.mic = browserMic();
    render(<App platform={b.platform} />);
    await screen.findByRole("img", { name: "Input level" });
    for (const ms of [100, 5_000, 60_000]) act(() => at(ms));
    expect(screen.getByRole("img", { name: "Input level" }).querySelectorAll(".on")).toHaveLength(0);
    expect(screen.queryByText(/No sound|muted/)).toBeNull();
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
