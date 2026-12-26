// DUB-178: a video that can't be loaded says so in the editor and in Record, and nothing is recorded without its video.
// On the Mac a video of two hours didn't load, and a take of it never ended.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const CANT = "This video can't be played.";

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); cleanup(); vi.restoreAllMocks(); });

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const draw = () => { const now = frames; frames = []; for (const f of now) f(0); };
const tick = (s: number) => act(() => { video().currentTime = s; draw(); });

describe("The editor (DUB-178)", () => {
  it("says a video can't be played, and keeps the lines", async () => {
    const d = desktop();
    d.projects.rows = [PILOT];
    d.projects.scripts.p = { characters: [], lines: [{ id: "1", character: null, startMs: 1_000, endMs: 3_000, text: "Ha!" }] };
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    const v = await screen.findByLabelText("Pilot video") as HTMLVideoElement;
    // On a line, so its subtitle shows; it was drawn over the message (Mac test, 26 Dec).
    act(() => { v.currentTime = 2; v.dispatchEvent(new Event("timeupdate")); });
    expect(document.querySelector(".stage-sub")?.textContent).toBe("Ha!");
    fireEvent.error(v);
    expect(document.querySelector(".stage-sub")).toBeNull();
    expect(screen.getByText(CANT).getAttribute("role")).toBe("alert");
    expect(screen.queryByLabelText("Pilot video")).toBeNull();
    expect(button(/^Play$/).disabled).toBe(true);
    expect(within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option")).toHaveLength(1);
  });
});

describe("Record (DUB-178)", () => {
  async function open(startMs = 5_000) {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = {
      characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
      lines: [{ id: "a", character: "v", startMs, endMs: startMs + 2_000, text: "Hold the course." }],
    };
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs, endMs: startMs + 2_000 }];
    const mic = new FakeMic("allowed");
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} />);
    await waitFor(() => expect(button(/^Record/).disabled).toBe(false));
    return { mic, takes };
  }

  it("says a video can't be played, and Record and Preview are off, with their keys too", async () => {
    const { mic } = await open();
    expect(document.querySelector(".stage-sub")).toBeTruthy();
    fireEvent.error(video());
    expect(document.querySelector(".stage-sub")).toBeNull();
    expect(screen.getByText(CANT).getAttribute("role")).toBe("alert");
    expect([button(/^Record/).disabled, button(/^Preview/).disabled]).toEqual([true, true]);
    fireEvent.keyDown(document.body, { key: "r" });
    fireEvent.keyDown(document.body, { key: " " });
    act(draw);
    expect(screen.queryByRole("timer", { name: "Countdown" })).toBeNull();
    expect(button(/^Record/)).toBeTruthy(); // not Stop
    expect(mic.recording).toBe(false);
  });

  it("ends the countdown when the video fails during it", async () => {
    const { mic } = await open();
    fireEvent.click(button(/^Record/));
    expect(screen.getByRole("timer", { name: "Countdown" })).toBeTruthy();
    fireEvent.error(video());
    expect(screen.queryByRole("timer", { name: "Countdown" })).toBeNull();
    expect(screen.getByText(CANT)).toBeTruthy();
    expect(mic.recording).toBe(false);
  });

  it("keeps what was said when the video fails during a take", async () => {
    const { mic } = await open();
    fireEvent.click(button(/^Record/));
    tick(5);
    expect(mic.recording).toBe(true);
    fireEvent.error(video());
    await waitFor(() => expect(button(/^Retake/).disabled).toBe(true));
    expect(mic.recording).toBe(false);
  });

  it("doesn't start a take at the video's start before the video is there", async () => {
    let there = 0;
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(() => there);
    const { mic } = await open(0);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    fireEvent.click(button(/^Record/));
    act(() => { vi.advanceTimersByTime(3_500); draw(); });
    expect(mic.recording).toBe(false);
    there = 4;
    act(draw);
    expect(mic.recording).toBe(true);
  });
});
