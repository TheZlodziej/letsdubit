// DUB-29, second round (Jakub, 17 Dec 03:51): "the subtitle should not be selectable on the timeline", "when you start
// another party with the same project, it continues from where you left instead of starting over", "dubbed videos are
// not showing on the list", "waveform more detailed ... more like 'original' one but more dense ... starting with all
// samples at 0 and then updating each sample", "character filter in dubbing screen needs to not have default on-focus
// border", "some of the buttons dont use theme's text color so they end up being black on dark mode".
import { savedAt } from "../../client/ui/src/features/projects/format";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes, FakeVideos } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const tokens = readFileSync(resolve(__dirname, "../../client/ui/src/tokens/tokens.css"), "utf8");
const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
  lines: [
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." },
    { id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it and keep moving." },
  ],
};

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function takesFor(seed?: (t: FakeTakes) => void) {
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  return takes;
}
const items = () => within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button");
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

async function record(seed?: (t: FakeTakes) => void) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = structuredClone(SCRIPT);
  projects.loud = new Uint8Array(1500).fill(100);
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takesFor(seed)} mic={mic} onDone={() => {}} onSettings={() => {}} />);
  await waitFor(() => expect(items()).toHaveLength(3));
  return { mic };
}
const bars = (track: string) => [...document.querySelectorAll(`[data-track="${track}"] .rec-wave > span`)] as HTMLElement[];
const h = (b: HTMLElement) => parseFloat(b.style.height);

describe("Dubbing tracks (DUB-29, 03:51)", () => {
  it("the subtitle on the tracks can't be selected", () => {
    expect(css).toMatch(/\.rec-tracks\{[^}]*user-select:none/);
  });

  it("Original is denser bars: 160 across the cue, 1 px apart", async () => {
    await record();
    fireEvent.click(items()[1]);
    await waitFor(() => expect(bars("original")).toHaveLength(160));
    expect(css).toMatch(/\.rec-wave\{[^}]*gap:1px/);
  });

  it("your take is bars like Original's: all at rest, filling in as you record", async () => {
    const { mic } = await record();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10);
    // 7 s to 13 s over 160 bars: 37.5 ms each. The line starts at bar 80.
    let take = bars("take");
    expect(take).toHaveLength(160);
    expect(take.every((b) => h(b) === 2)).toBe(true);
    act(() => mic.level!(0.8));
    tick(10.3);
    take = bars("take");
    expect(h(take[80])).toBeGreaterThan(20);
    expect(h(take[79])).toBe(2);
    expect(h(take[100])).toBe(2);
    expect(css).toMatch(/\.rec-wave-take>span\{[^}]*background:var\(--primary\)/);
  });

  it("a saved take is the same bars, at rest outside the take", async () => {
    await record((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    await waitFor(() => expect(h(bars("take")[90])).toBeGreaterThan(2));
    expect(bars("take")).toHaveLength(160);
    expect(h(bars("take")[40])).toBe(2);
  });
});

describe("Dubbing screen looks (DUB-29, 03:51)", () => {
  it("fields have no browser focus ring; their border takes the colour", () => {
    // No ".dp" wraps the app, so the rule is on .fld itself.
    expect(css).toMatch(/\n\.fld:focus-visible\{[^}]*outline:none[^}]*border-color:var\(--primary\)/);
  });

  it("text on primary buttons is the theme's light text in dark mode", () => {
    expect(tokens).toMatch(/--on-primary: light-dark\(#FFFFFF, #ECEDEF\)/);
  });
});

describe("Starting over (DUB-29, 03:51)", () => {
  async function start(seed?: (t: FakeTakes) => void) {
    const d = desktop();
    const takes = takesFor(seed);
    d.projects.rows = [PILOT];
    d.projects.scripts.p = structuredClone(SCRIPT);
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic("allowed") }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    await choose(() => screen.getByLabelText("Project"), "p");
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    return takes;
  }

  it("a project with takes from before asks; Start over clears them", async () => {
    const takes = await start((t) => t.seed("p", "a", "kept", 1_200));
    const ask = await screen.findByRole("alertdialog", { name: "Start over?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(takes.calls).toContain("clear");
    expect(screen.queryAllByRole("img", { name: "Kept" })).toHaveLength(0);
  });

  it("Continue keeps them", async () => {
    const takes = await start((t) => t.seed("p", "a", "kept", 1_200));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Start over?" })).getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(takes.calls).not.toContain("clear");
    expect(screen.getAllByRole("img", { name: "Kept" })).toHaveLength(1);
  });

  it("Escape stays on Host a party", async () => {
    await start((t) => t.seed("p", "a", "kept", 1_200));
    await screen.findByRole("alertdialog", { name: "Start over?" });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy();
  });

  it("a fresh project starts without asking", async () => {
    const takes = await start();
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(takes.calls).not.toContain("clear");
  });
});

describe("Dubbed videos (DUB-29, 03:51)", () => {
  it("lists what you exported, newest first, with a way to its folder", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [
      { folder: "C:\\V\\Pilot 2026-12-17", video: "C:\\V\\Pilot 2026-12-17\\Pilot (dubbed).mp4", project: "Pilot", voices: ["Vela, Ola", "Bolt, Jakub"], lengthMs: 125_000, dubbedMs: Date.now() },
      { folder: "C:\\V\\Muffin 2026-12-15", video: null, project: "Muffin", voices: [], lengthMs: 75_000, dubbedMs: Date.now() - 2 * 86_400_000 },
    ];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    const rows = await screen.findAllByRole("row");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Pilot"), expect.stringContaining("Muffin"),
    ]);
    expect(rows[0].textContent).toContain("Vela, Ola; Bolt, Jakub");
    expect(rows[0].textContent).toContain("2:05");
    // The save date itself, not "Just now" (Jakub, 17 Dec 15:17: "creation (save) date").
    expect(rows[0].textContent).toContain(savedAt(videos.rows[0].dubbedMs));
    expect(screen.queryByText("No dubbed videos yet")).toBeNull();
    // No Show in folder button: it's in the row's menu, by right-click or ⋯ (Jakub, 17 Dec 16:06).
    expect(within(rows[0]).queryByRole("button", { name: /in folder/ })).toBeNull();
    fireEvent.contextMenu(rows[0]);
    expect(within(screen.getByRole("menu", { name: "Pilot actions" })).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Show in folder", "Rename", "Delete"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Show in folder" }));
    expect(videos.shown).toEqual(["C:\\V\\Pilot 2026-12-17\\Pilot (dubbed).mp4"]);
    fireEvent.click(within(rows[1]).getByRole("button", { name: "More for Muffin" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Show in folder" }));
    expect(videos.shown.at(-1)).toBe("C:\\V\\Muffin 2026-12-15");
  });

  // Jakub, 17 Dec 15:17: "Dubbed videos should show a preview image and creation (save) date in the table".
  it("shows a picture of each video, and the date and time it was saved", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    const at = new Date(2026, 11, 17, 15, 7).getTime();
    videos.rows = [
      { folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: at, pictureUrl: "asset://pilot.jpg" },
      { folder: "C:\\V\\Old", video: null, project: "Old", voices: [], lengthMs: 1000, dubbedMs: at, pictureUrl: null },
    ];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    const rows = await screen.findAllByRole("row");
    expect(rows[0].querySelector("img.thumb")?.getAttribute("src")).toBe("asset://pilot.jpg");
    expect(rows[1].querySelector("img")).toBeNull();
    expect(rows[1].querySelector("span.thumb")).toBeTruthy();
    expect(rows[0].textContent).toContain("17 Dec 2026, 15:07");
    expect(screen.getByText("Saved", { selector: ".th span" })).toBeTruthy();
  });

  it("the save date reads day, month, year and time", () => {
    expect(savedAt(new Date(2026, 0, 5, 9, 3).getTime())).toBe("5 Jan 2026, 09:03");
  });

  // Jakub, 17 Dec 15:49: "No way to remove dubbed videos from the list (warn that its permanent delete)".
  it("Delete asks first, saying it's permanent, then removes the video and its files", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [
      { folder: "C:\\V\\Pilot 2026-12-17", video: null, project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: 2 },
      { folder: "C:\\V\\Muffin 2026-12-15", video: null, project: "Muffin", voices: [], lengthMs: 1000, dubbedMs: 1 },
    ];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    const rows = await screen.findAllByRole("row");
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Delete Pilot" }));
    const ask = screen.getByRole("alertdialog", { name: "Delete Pilot?" });
    expect(ask.textContent).toContain("C:\\V\\Pilot 2026-12-17");
    expect(ask.textContent).toContain("can't be undone");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(videos.removed).toEqual([]);
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Delete Pilot" }));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })); });
    expect(videos.removed).toEqual(["C:\\V\\Pilot 2026-12-17"]);
    await waitFor(() => expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual([expect.stringContaining("Muffin")]));
  });

  // Jakub, 17 Dec 16:07: "add search for that, allow renaming".
  it("Search finds videos by name or cast; Rename from the menu", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [
      { folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: ["Vela, Ola"], lengthMs: 1000, dubbedMs: 2 },
      { folder: "C:\\V\\Muffin", video: null, project: "Muffin", voices: ["Bolt, Jakub"], lengthMs: 1000, dubbedMs: 1 },
    ];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    await screen.findAllByRole("row");
    const search = screen.getByRole("searchbox", { name: "Search dubbed videos" });
    fireEvent.change(search, { target: { value: "muf" } });
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual([expect.stringContaining("Muffin")]);
    fireEvent.change(search, { target: { value: "ola" } });
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual([expect.stringContaining("Pilot")]);
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.contextMenu(screen.getAllByRole("row")[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const dialog = screen.getByRole("dialog", { name: "Rename Pilot" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Pilot, take two" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Rename" })); });
    expect(videos.renamed).toEqual([["C:\\V\\Pilot", "Pilot, take two"]]);
    await waitFor(() => expect(screen.getAllByRole("row")[0].textContent).toContain("Pilot, take two"));
  });

  it("says so when there are none", async () => {
    const d = desktop();
    render(<App platform={{ ...d.platform, videos: new FakeVideos() }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    expect(await screen.findByText("No dubbed videos yet")).toBeTruthy();
  });
});
