// DUB-100, Jakub, 23 Dec: "When the line starts without anything before it make sure the 3s countdown is still happening.
// Right now if there is no video to play before that it will immediately start it".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const script = (startMs: number): Script => ({
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs, endMs: startMs + 2_000, text: "Hold the course." }],
});

let frames: FrameRequestCallback[] = [];
let playing = false;
beforeEach(() => {
  frames = [];
  playing = false;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => { playing = true; });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => { playing = false; });
});
afterEach(() => { vi.useRealTimers(); cleanup(); vi.restoreAllMocks(); });

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const count = () => screen.queryByRole("timer", { name: "Countdown" })?.textContent ?? null;
const draw = () => { const now = frames; frames = []; for (const f of now) f(0); };
/** Time passes with the video standing still. */
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); draw(); });
const tick = (s: number) => act(() => { video().currentTime = s; draw(); });

/** The screen on a line at `startMs`, with Record just pressed. */
async function pressed(startMs: number, leadMs?: number) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = script(startMs);
  const takes = new FakeTakes();
  takes.lines.p = [{ id: "a", startMs, endMs: startMs + 2_000 }];
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}}
    clips={leadMs == null ? undefined : () => ({ url: "clip://a", leadMs })} />);
  const button = await screen.findByRole("button", { name: /^Record/ }) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  await within(screen.getByRole("navigation", { name: "Your lines" })).findByRole("button");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  fireEvent.click(button);
  return { takes, mic };
}

describe("The countdown is always 3 seconds (DUB-100)", () => {
  it("counts 3, 2, 1 on the still first frame for a line at 0:00, then records from the line's start", async () => {
    const { takes, mic } = await pressed(0);
    expect([count(), playing, video().currentTime]).toEqual(["3", false, 0]);
    // Pausing the video for the still frame isn't a stop from outside.
    fireEvent.pause(video());
    wait(1_100);
    expect(count()).toBe("2");
    wait(1_000);
    expect(count()).toBe("1");
    expect([playing, mic.recording]).toEqual([false, false]);
    wait(900);
    expect([count(), playing, mic.recording]).toEqual([null, true, true]);
    tick(3);
    vi.useRealTimers();
    await waitFor(() => expect(takes.saved).toHaveLength(1));
    expect(takes.saved[0].startMs).toBe(0);
  });

  it("stands still only for the part that is missing", async () => {
    const { mic } = await pressed(1_000);
    expect(count()).toBe("3");
    wait(1_900);
    expect([count(), playing]).toEqual(["2", false]);
    wait(100);
    expect([count(), playing]).toEqual(["1", true]);
    tick(0.9);
    expect([count(), mic.recording]).toEqual(["1", false]);
    tick(1);
    expect([count(), mic.recording]).toEqual([null, true]);
  });

  it("plays at once when there are 3 seconds before the line", async () => {
    await pressed(3_000);
    expect([playing, video().currentTime]).toEqual([true, 0]);
  });

  it("counts from 3 for a player in a party, whose clip starts 2 seconds before the line", async () => {
    const { mic } = await pressed(10_000, 2_000);
    expect([count(), playing]).toEqual(["3", false]);
    wait(1_000);
    expect([count(), playing]).toEqual(["2", true]);
    tick(2);
    expect([count(), mic.recording]).toEqual([null, true]);
  });

  it("Stop on the still frame calls the take off", async () => {
    const { takes, mic } = await pressed(0);
    wait(1_000);
    fireEvent.keyDown(document.body, { key: "Escape" });
    wait(5_000);
    expect([count(), playing, mic.recording, mic.held, takes.saved.length]).toEqual([null, false, false, false, 0]);
  });

  it("starts on time in a hidden page, which draws no frames", async () => {
    const { mic } = await pressed(0);
    act(() => { vi.advanceTimersByTime(3_000); });
    expect([playing, mic.recording]).toEqual([true, true]);
  });
});
