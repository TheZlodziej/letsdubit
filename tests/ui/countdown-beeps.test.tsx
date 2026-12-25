// DUB-143, Jakub, 25 Dec: "there should be beeping sound when the countdown is happening (beep on every number like
// beep (3) - beep (2) - beep (1) - ..".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webAudioBeep } from "../../client/ui/src/adapters/webaudio/beep";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project } from "../../client/ui/src/ports";
import { FakeBeep, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const count = () => screen.queryByRole("timer", { name: "Countdown" })?.textContent ?? null;
const draw = () => { const now = frames; frames = []; for (const f of now) f(0); };
const tick = (s: number) => act(() => { video().currentTime = s; draw(); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); draw(); });

/** The screen on a line at `startMs`, with Record just pressed. */
async function pressed(startMs: number, mic = new FakeMic("allowed")) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = {
    characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
    lines: [{ id: "a", character: "v", startMs, endMs: startMs + 2_000, text: "Hold the course." }],
  };
  const takes = new FakeTakes();
  takes.lines.p = [{ id: "a", startMs, endMs: startMs + 2_000 }];
  const beep = new FakeBeep();
  const view = render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} beep={beep} onDone={() => {}} onSettings={() => {}} />);
  const button = await screen.findByRole("button", { name: /^Record/ }) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  await within(screen.getByRole("navigation", { name: "Your lines" })).findByRole("button");
  expect(beep.beeps).toBe(0);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  fireEvent.click(button);
  return { beep, mic, view };
}

describe("The countdown beeps on every number (DUB-143)", () => {
  it("beeps once each on 3, 2 and 1, and not when the recording starts", async () => {
    const { beep, mic } = await pressed(5_000);
    expect([count(), beep.beeps]).toEqual(["3", 1]);
    tick(2.5);
    expect([count(), beep.beeps]).toEqual(["3", 1]);
    tick(3);
    expect([count(), beep.beeps]).toEqual(["2", 2]);
    tick(3.5);
    tick(4);
    expect([count(), beep.beeps]).toEqual(["1", 3]);
    tick(4.9);
    tick(5);
    expect([mic.recording, beep.beeps, beep.calls.at(-1)]).toEqual([true, 3, "stop"]);
    tick(6);
    expect(beep.beeps).toBe(3);
  });

  it("beeps on the still first frame too", async () => {
    const { beep } = await pressed(0);
    expect(beep.beeps).toBe(1);
    wait(1_000);
    expect(beep.beeps).toBe(2);
    wait(1_000);
    expect(beep.beeps).toBe(3);
  });

  it("beeps once on 3 when the video starts a hair before the countdown", async () => {
    const { beep } = await pressed(5_000);
    tick(1.9999);
    tick(2.02);
    expect([count(), beep.beeps]).toEqual(["3", 1]);
  });

  it("turns the sound on in the press, also when the microphone is still turning on", async () => {
    const mic = new FakeMic("allowed");
    mic.turning = new Promise(() => {});
    const { beep } = await pressed(5_000, mic);
    expect([beep.calls.includes("ready"), beep.beeps]).toEqual([true, 0]);
  });

  it("Esc silences it, and the next countdown beeps from 3 again", async () => {
    const { beep } = await pressed(5_000);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(beep.calls.at(-1)).toBe("stop");
    tick(3);
    expect(beep.beeps).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    expect([count(), beep.beeps]).toEqual(["3", 2]);
  });

  it("leaving Record silences it", async () => {
    const { beep, view } = await pressed(5_000);
    view.unmount();
    expect(beep.calls.at(-1)).toBe("stop");
  });

  it("doesn't beep in a Preview", async () => {
    const { beep } = await pressed(5_000);
    fireEvent.keyDown(document.body, { key: "Escape" });
    const before = beep.beeps;
    fireEvent.keyDown(document.body, { key: " " });
    tick(3);
    tick(4);
    expect(beep.beeps).toBe(before);
  });
});

describe("The beep's sound (DUB-143)", () => {
  /** Web Audio that writes down when each tone starts and stops. */
  function fakeAudio() {
    const tones: { from: number; to: number; cut: boolean }[] = [];
    const peaks: number[] = [];
    const ctx = {
      currentTime: 10, state: "suspended", destination: {},
      resume: vi.fn(async () => { ctx.state = "running"; }),
      createGain: () => ({ gain: { setValueAtTime: (v: number) => peaks.push(v), linearRampToValueAtTime: (v: number) => peaks.push(v) }, connect: () => {} }),
      createOscillator: () => {
        const tone = { from: -1, to: -1, cut: false };
        tones.push(tone);
        return { frequency: { value: 0 }, connect: (n: unknown) => n, start: (t: number) => { tone.from = t; },
          stop: (t?: number) => { if (t == null) tone.cut = true; else tone.to = t; } };
      },
    };
    vi.stubGlobal("AudioContext", function () { return ctx; });
    return { ctx, tones, peaks };
  }

  it("is short and not loud, and over long before the take", () => {
    const { tones, peaks } = fakeAudio();
    webAudioBeep().beep();
    expect(tones[0].from).toBe(10);
    expect(tones[0].to - tones[0].from).toBeLessThanOrEqual(0.15);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.3);
  });

  it("resumes a sound the browser held back", () => {
    const { ctx } = fakeAudio();
    webAudioBeep().ready();
    expect(ctx.resume).toHaveBeenCalled();
  });

  it("drops a beep that is still waiting when the next one comes or it's stopped", () => {
    const { tones } = fakeAudio();
    const b = webAudioBeep();
    b.beep();
    b.beep();
    expect(tones.map((t) => t.cut)).toEqual([true, false]);
    b.stop();
    expect(tones.map((t) => t.cut)).toEqual([true, true]);
  });
});
