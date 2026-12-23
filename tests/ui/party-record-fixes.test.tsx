// Jakub, 20 Dec: "missing character filter in desktop app and the colors are not different (when joining someone
// else's lobby)"; "The preview waveform is different from when you stop recording." (DUB-54)
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import { browserMic } from "../../client/ui/src/adapters/browser";
import type { Project, Script } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { optionsOf } from "./fakes/select";

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  // Room for 160 waveform bars (DUB-95).
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const list = () => screen.getByRole("navigation", { name: "Your lines" });
const items = () => within(list()).getAllByRole("button");

describe.each(["browser", "desktop"])("A player's Record, %s: each character's colour and the filter", (where) => {
  const ROLES = [
    { name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola", kept: 0 },
    { name: "Rook", colour: "#F59E0B", lines: 1, playedBy: "Ola", kept: 0 },
    { name: "Bolt", colour: "#22C55E", lines: 4, playedBy: "Marek", kept: 0 },
  ];
  // A clip's line names its character, as roles do.
  const clip = (id: string, character: string, startMs: number, text: string) => ({ line: { id, character, startMs, endMs: startMs + 1000, text }, leadMs: 1000, url: `blob:${id}` });

  it("shows whose each line is, in that character's colour, and filters by character", async () => {
    const d = where === "browser" ? browser() : desktopPlayer();
    d.player.clipFiles = [clip("1", "Vela", 2_000, "Hold the course."), clip("2", "Rook", 6_000, "Seal it.")];
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [], roles: ROLES,
      clips: [{ character: "Vela", count: 1 }, { character: "Rook", count: 1 }], recording: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await within(await screen.findByRole("navigation", { name: "Your lines" })).findByRole("button", { name: /Hold the course/ });
    await waitFor(() => expect(items()[0].style.getPropertyValue("--who")).toBe("#A98BFF"));
    expect(items()[1].style.getPropertyValue("--who")).toBe("#F59E0B");
    expect(items()[1].textContent).toContain("Rook");
    expect(optionsOf(screen.getByLabelText("Character"))).toEqual(["All characters", "Vela", "Rook"]);
  });
});

describe("Your take's waveform while recording matches the saved one", () => {
  const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
  const SCRIPT: Script = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." }] };
  const video = () => document.querySelector("video") as HTMLVideoElement;
  const tick = (s: number) => act(() => {
    video().currentTime = s;
    const now = frames;
    frames = [];
    for (const f of now) f(s * 1000);
  });

  it("draws the mic's peaks, as the saved take's waveform does, not the meter's level", async () => {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    const mic = new FakeMic("allowed");
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}} />);
    await waitFor(() => expect(items()).toHaveLength(1));
    await waitFor(() => expect(mic.level).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(7); tick(10);
    // A quiet meter level, a loud peak: the bar is the peak's height (2 px + 30 px at full, in decibels: DUB-87).
    act(() => mic.level!(0.2, 0.9));
    tick(10.2);
    const hs = [...document.querySelectorAll('[data-track="take"] [data-live] > span')].map((b) => parseFloat((b as HTMLElement).style.height));
    expect(Math.max(...hs)).toBeCloseTo(31.4, 1);
  });

  it("the browser's mic reports the loudest sample with the level", async () => {
    class FakeAudio {
      state = "running";
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 4, getFloatTimeDomainData: (b: Float32Array) => b.set([0.1, -0.7, 0.2, 0]) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    Object.assign(globalThis, { AudioContext: FakeAudio });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }), enumerateDevices: async () => [] },
    });
    const peaks: number[] = [];
    const m = browserMic();
    await m.open(null, (_, peak) => peaks.push(peak));
    m.close();
    expect(peaks[0]).toBeCloseTo(0.7);
  });
});
