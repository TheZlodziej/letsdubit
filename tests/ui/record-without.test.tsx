// DUB-57 and DUB-207: once the voices are split, a line plays as its background, its character and the other voices.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { blobs, lineSounds, part } from "./fakes/sounds";
import { retake } from "./fakes/still";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
  lines: [
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." },
    { id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." },
  ],
};

let frames: FrameRequestCallback[] = [];
let played: HTMLMediaElement[] = [];
beforeEach(() => {
  frames = [];
  played = [];
  localStorage.clear();
  blobs();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { played.push(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function setup(split: boolean) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const asked: string[] = [];
  if (split) projects.lineSounds = async (_id, line) => { asked.push(line); return lineSounds(); };
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={vi.fn()} />);
  const list = screen.getByRole("navigation", { name: "Your lines" });
  await waitFor(() => expect(within(list).getAllByRole("button")).toHaveLength(2));
  fireEvent.click(within(list).getAllByRole("button")[1]!);
  return { asked };
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const others = () => part("others");
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

describe("Recording plays the line's own sounds (DUB-57, DUB-207)", () => {
  it("the video is silent and the line's own sounds play, the first take too", async () => {
    const { asked } = await setup(true);
    await waitFor(() => expect(asked).toEqual(["a", "b"]));
    await waitFor(() => expect(others()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(played).toContain(others());
    expect([video().volume, video().muted]).toEqual([0, true]);
    expect([part("background")!.volume, part("voice")!.volume, others()!.volume]).toEqual([1, 0.5, 0.75]);
    // They start 3 s before the line, at 7 s; 70 ms ahead, as long as a sound takes to begin.
    expect(others()!.currentTime).toBe(1.07);
  });

  // DUB-190: with a separated sound shorter than the video, the page froze on the Mac: past its end it was put right and
  // played again on every frame.
  it("lets a sound end before the video does, and plays it again before that", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    let put = 0, at = 0;
    Object.defineProperty(others()!, "duration", { configurable: true, get: () => 4 });
    Object.defineProperty(others()!, "currentTime", { configurable: true, get: () => at, set: (s: number) => { put++; at = Math.min(4, s); } });
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    const before = [put, played.filter((p) => p === others()).length];
    expect(at).toBe(1.07);
    // It ended a little before the video was there: played now, it would start over.
    at = 4;
    for (const s of [10.95, 11.05, 11.5, 11.9, 12.4]) tick(s);
    expect([put, played.filter((p) => p === others()).length]).toEqual(before);
    // The take goes on to its end.
    tick(13);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Retake/ })).toBeTruthy());
    fireEvent.click(await retake());
    tick(8);
    expect([put > before[0], at]).toEqual([true, 1.07]);
  });

  it("without split voices the whole video is 15 dB down during the line", async () => {
    await setup(false);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(others()).toBeNull();
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBeCloseTo(0.178, 3);
  });

  // Jakub, 21 Dec 01:15: "The quality of that is very bad". A sound dropped in one frame.
  it("goes down over 50 ms, not at once", async () => {
    await setup(false);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8); tick(9.99);
    expect(video().volume).toBe(1);
    tick(10.01);
    expect(video().volume).toBeCloseTo(0.6, 5);
    tick(10.06);
    expect(video().volume).toBeCloseTo(0.178, 3);
  });
});
