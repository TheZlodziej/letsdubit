// DUB-57, Jakub 20 Dec 23:11: "I'd like to not hear the original voice lines at all when I'm recording them". Once the
// voices are split, Record plays the music and the other characters without the line's character, not the video's sound.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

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
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={vi.fn()} onSettings={vi.fn()} />);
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

describe("Record plays the sound without your character's voice (DUB-57)", () => {
  it("plays the music and the others in place of the video's sound, at full level during the line", async () => {
    const { asked } = await setup(true);
    await waitFor(() => expect(others()?.getAttribute("src")).toBe("without://b"));
    expect(asked).toEqual(["v", "b"]);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(played).toContain(others());
    expect(video().volume).toBe(0);
    expect(others()!.currentTime).toBe(8);
    tick(10.5);
    expect(video().volume).toBe(0);
    expect(others()!.volume).toBe(1);
  });

  it("Mute the original silences it during the line", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    fireEvent.click(screen.getByRole("switch", { name: "Mute the original" }));
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(others()!.volume).toBe(1);
    tick(10.5);
    expect(others()!.volume).toBe(0);
  });

  it("without split voices the video plays, turned down during the line, as before", async () => {
    await setup(false);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(others()).toBeNull();
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBeLessThan(0.5);
  });
});
