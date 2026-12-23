// DUB-95 (Jakub, 23 Dec): "each little waveform pistil should be the same width no matter the screen width. Instead of
// squishing the waveform decrease it's accuracy (less pistils but the same width)."
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
// The tracks show 7 s to 13 s.
const SCRIPT: Script = {
  characters: [{ id: "b", name: "Bolt", colour: "#E5484D" }],
  lines: [{ id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." }],
};

let room = 0;
let watching = new Set<() => void>();
let frames: FrameRequestCallback[] = [];
const resize = (px: number) => act(() => { room = px; for (const look of watching) look(); });

beforeEach(() => {
  watching = new Set();
  frames = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => room);
  vi.stubGlobal("ResizeObserver", class {
    constructor(private look: () => void) {}
    observe() { watching.add(this.look); }
    unobserve() {}
    disconnect() { watching.delete(this.look); }
  });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function record(px: number, loud: Uint8Array<ArrayBuffer>, seed?: (t: FakeTakes) => void) {
  room = px;
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = structuredClone(SCRIPT);
  projects.loud = loud;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}} />);
  await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button")).toHaveLength(1));
  return mic;
}
const heights = (track: string) => [...document.querySelectorAll(`[data-track="${track}"] .rec-wave > span`)].map((b) => parseFloat((b as HTMLElement).style.height));
const tick = (s: number) => act(() => {
  (screen.getByLabelText("Pilot video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

describe("Waveform bars keep one width (DUB-95)", () => {
  it("a bar is 3px wide with a 1px gap, and neither grows nor shrinks", () => {
    expect(css).toMatch(/\.rec-wave>span\{[^}]*flex:0 0 3px/);
    expect(css).toMatch(/\.rec-wave\{[^}]*gap:1px/);
    expect(css).not.toMatch(/\.rec-wave\{[^}]*padding/);
  });

  it("less room draws fewer bars, in both tracks, as the window is resized", async () => {
    await record(800, new Uint8Array(1500).fill(100), (t) => t.seed("p", "b", "recorded", 10_000));
    await waitFor(() => { expect(heights("original")).toHaveLength(200); expect(heights("take")).toHaveLength(200); });
    resize(400);
    expect(heights("original")).toHaveLength(100);
    expect(heights("take")).toHaveLength(100);
    resize(1200);
    expect(heights("original")).toHaveLength(300);
  });

  it("only whole bars are drawn: the last one is never cut", async () => {
    await record(403, new Uint8Array(1500).fill(100));
    // The 101st bar is at 400 to 403px.
    await waitFor(() => expect(heights("original")).toHaveLength(101));
    resize(402);
    expect(heights("original")).toHaveLength(100);
  });

  it("fewer bars still show the loudest moment, at its own time", async () => {
    const loud = new Uint8Array(1500);
    loud[500] = 255; // 10 s: halfway
    await record(800, loud);
    await waitFor(() => expect(heights("original").indexOf(32)).toBe(100));
    resize(200);
    expect(heights("original").flatMap((h, i) => (h > 2 ? [i] : []))).toEqual([25]);
    // A room that isn't a whole number of bars doesn't shift them: 10 s is at 201px, in the bar from 200px.
    resize(402);
    expect(heights("original")[50]).toBe(32);
  });

  it("a wide window leaves no gaps between bars shorter than a loudness value", async () => {
    await record(2400, new Uint8Array(1500).fill(100));
    await waitFor(() => expect(heights("original")).toHaveLength(600));
    expect(Math.min(...heights("original"))).toBeGreaterThan(2);
  });

  it("the live take has the same bars, without gaps in a wide window", async () => {
    const mic = await record(2400, new Uint8Array(1500).fill(100));
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(7); tick(10);
    for (let s = 10; s < 10.5; s += 0.016) { tick(s); act(() => mic.level!(0.8, 0.8)); }
    const live = heights("take");
    expect(live).toHaveLength(600);
    expect(live[299]).toBe(2);
    expect(Math.min(...live.slice(300, 349))).toBeGreaterThan(20);
    expect(live[360]).toBe(2);
  });
});
