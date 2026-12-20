// DUB-57, Jakub 20 Dec 23:11 and 21 Dec 00:14: once the voices are split, Record's Mute plays the music and the other
// characters without the line's character; with Mute off the video plays as it is.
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

describe("Record's Mute cuts your character's voice out (DUB-57)", () => {
  // Jakub, 21 Dec 00:14: "the preview should show the original voice without cutout. If you mute it then it should
  // be with the cutout".
  it("plays the video's own sound, turned down during the line, while Mute is off", async () => {
    const { asked } = await setup(true);
    await waitFor(() => expect(others()?.getAttribute("src")).toBe("without://b"));
    expect(asked).toEqual(["v", "b"]);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(played).not.toContain(others());
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBeLessThan(0.5);
  });

  it("Mute plays the music and the others without your character, at full level", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    const mute = screen.getByRole("switch", { name: "Mute the original" });
    expect(mute.getAttribute("title")).toBe("Mute your character's voice");
    fireEvent.click(mute);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(played).toContain(others());
    expect(video().volume).toBe(0);
    expect(others()!.currentTime).toBe(8);
    tick(10.5);
    expect(video().volume).toBe(0);
    expect(others()!.volume).toBe(1);
  });

  it("without split voices Mute silences the video during the line, as before", async () => {
    await setup(false);
    fireEvent.click(screen.getByRole("switch", { name: "Mute the original" }));
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(8);
    expect(others()).toBeNull();
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBe(0);
  });

  // Jakub, 21 Dec 00:17: "When you record something automatically apply that cut-out toggle."
  it("switches Mute on once a take is recorded, so the preview has the cut-out", async () => {
    await setup(true);
    await waitFor(() => expect(others()).toBeTruthy());
    const mute = () => screen.getByRole("switch", { name: "Mute the original" });
    expect(mute().getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(mute().getAttribute("aria-checked")).toBe("true"));
    // Another line without a take starts with it off; back on the recorded one it is on again.
    const lines = within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button");
    fireEvent.click(lines[0]!);
    await waitFor(() => expect(mute().getAttribute("aria-checked")).toBe("false"));
    fireEvent.click(lines[1]!);
    await waitFor(() => expect(mute().getAttribute("aria-checked")).toBe("true"));
  });

  it("leaves Mute off after a take without split voices", async () => {
    await setup(false);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Retake/ })).toBeTruthy());
    expect(screen.getByRole("switch", { name: "Mute the original" }).getAttribute("aria-checked")).toBe("false");
  });
});
