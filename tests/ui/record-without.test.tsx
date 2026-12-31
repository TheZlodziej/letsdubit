// DUB-57, Jakub 20 Dec 23:11 and 21 Dec 00:14: recording a line plays it without the character's own voice; the music and
// the others play on once the voices are split. Since DUB-202 the slider beside it is only the volume.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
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
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { played.push(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function setup(split: boolean) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const asked: string[] = [];
  if (split) projects.without = async (_id: string, character: string) => { asked.push(character); return `without://${character}`; };
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={vi.fn()} />);
  const list = screen.getByRole("navigation", { name: "Your lines" });
  await waitFor(() => expect(within(list).getAllByRole("button")).toHaveLength(2));
  fireEvent.click(within(list).getAllByRole("button")[1]!);
  return { asked };
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const others = () => document.querySelector("audio[data-others]") as HTMLAudioElement | null;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

describe("Recording plays the line without your character's voice (DUB-57, DUB-202)", () => {
  const slider = () => screen.getByRole("slider", { name: "Volume" });

  // Jakub, 31 Dec: "when you are doing the first take it should automatically switch to a mode without your character voice".
  it("the first take too: the sound without your character takes over during the line", async () => {
    const { asked } = await setup(true);
    await waitFor(() => expect(others()?.getAttribute("src")).toBe("without://b"));
    expect(asked).toEqual(["v", "b"]);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(played).toContain(others());
    expect(video().volume).toBe(1);
    expect(others()!.volume).toBe(0);
    expect(others()!.currentTime).toBe(8);
    tick(10.5);
    expect(video().volume).toBe(0);
    expect(others()!.volume).toBe(1);
  });

  // DUB-190: with a separated sound shorter than the video, the page froze on the Mac: past its end it was put right and
  // played again on every frame.
  it("lets the sound without your character end before the video does, and plays it again before that", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    let put = 0, at = 0;
    Object.defineProperty(others()!, "duration", { configurable: true, get: () => 11 });
    Object.defineProperty(others()!, "currentTime", { configurable: true, get: () => at, set: (s: number) => { put++; at = Math.min(11, s); } });
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    const before = [put, played.filter((p) => p === others()).length];
    expect(at).toBe(8);
    // It ended a little before the video was there: played now, it would start over.
    at = 11;
    for (const s of [10.95, 11.05, 11.5, 11.9, 12.4]) tick(s);
    expect([put, played.filter((p) => p === others()).length]).toEqual(before);
    // The take goes on to its end.
    tick(13);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Retake/ })).toBeTruthy());
    fireEvent.click(await retake());
    tick(8);
    expect([put > before[0], at]).toEqual([true, 8]);
  });

  it("the slider is the volume of it all", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    fireEvent.change(slider(), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect([video().volume, others()!.volume]).toEqual([0.5, 0]);
    tick(10.5);
    expect([video().volume, others()!.volume]).toEqual([0, 0.5]);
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

  // Jakub, 21 Dec 01:15: "The quality of that is very bad". The voice dropped in one frame at the line's edge.
  it("goes down over 50 ms at the line's start, not at once", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8); tick(9.99);
    expect(video().volume).toBe(1);
    tick(10.01);
    expect(video().volume).toBeCloseTo(0.6, 5);
    expect(others()!.volume).toBeCloseTo(0.4, 5);
    tick(10.06);
    expect(video().volume).toBe(0);
  });

  // Jakub, 21 Dec 01:15: "the slider doesn't fit". It sat right against "Original", 44px wide; now it goes under the
  // name, as wide as the column.
  it("sits under the track's name, as wide as the column", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.rec-trk>\.nm\{[^}]*flex-direction:column/);
    expect(css).toMatch(/input\[type=range\]\{[^}]*width:100%;min-width:0/);
    expect(css).not.toMatch(/\.rec-level\{[^}]*width/);
  });
});
