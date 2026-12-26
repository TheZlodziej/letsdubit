// DUB-26 (Jakub, 17 Dec 00:49): the Record screen. "recording lines with splitters", "no way to start the
// recording to preview it before we record anything", "my take should be shown as a wave form ... in my color",
// "no way to go back to host a party screen (this should also show that your progress is gonna be lost)",
// "Stop should end a take (and be used)", "when playing and trying to switch a tab it should prompt the user that
// the game is going to end", "down/up arrow on the list should switch the line", "Move take start buttons should appear
// before you start recording", "the primary color should be the one you are recording ... The character name should
// also appear", "add filtering by character ... do one character at a time".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import { peaks } from "../../client/ui/src/features/record/peaks";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, desktopPlayer, FakeMic, FakeProjects, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { retake } from "./fakes/still";
import { choose, optionsOf } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
  lines: [
    { id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." },
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it and keep moving." },
  ],
};

let frames: FrameRequestCallback[] = [];
let played: HTMLMediaElement[] = [];
beforeEach(() => {
  // Room for 160 waveform bars (DUB-95).
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  frames = [];
  played = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { played.push(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function parts(seed?: (t: FakeTakes) => void) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  return { projects, takes, mic: new FakeMic("allowed") };
}

async function ready(seed?: (t: FakeTakes) => void) {
  const p = parts(seed);
  const done = vi.fn();
  render(<RecordScreen project={PILOT} projects={p.projects} takes={p.takes} mic={p.mic} onDone={done} />);
  await waitFor(() => expect(items()).toHaveLength(3));
  return { ...p, done };
}

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const list = () => screen.getByRole("navigation", { name: "Your lines" });
const items = () => within(list()).getAllByRole("button");
const current = () => items().find((b) => b.getAttribute("aria-current") === "step")!;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const root = () => document.querySelector(".rec-body") as HTMLElement;

describe("Record screen layout (DUB-26)", () => {
  it("has splitters for the video and for the line list", async () => {
    await ready();
    const video = screen.getByRole("separator", { name: "Resize video" });
    // Regression, Jakub, 20 Dec 04:28: "this scrollbars should not appear". The tracks can't be made lower than they
    // are, and the playhead at their right end doesn't make them scroll.
    expect(video.getAttribute("aria-valuemin")).toBe("184");
    expect(css).toMatch(/\.rec-under\{[^}]*overflow:hidden/);
    expect(screen.getByRole("separator", { name: "Resize line list" })).toBeTruthy();
  });

  // Regression, Jakub, 23 Dec: "when the screen is too small the take buttons in dub screen, should adapt to screen size
  // (or wrap to new line/switch layout and add scrollbar)". The wrapped Move take start row covered Your take in the Mac app.
  it("the tracks keep their height when the Move take start row wraps, and a low window scrolls", async () => {
    await ready();
    const under = document.querySelector<HTMLElement>(".rec-under")!;
    expect([under.style.height, under.style.minHeight]).toEqual(["", "178px"]);
    expect(css).toMatch(/\.rec-under\{flex-shrink:0;/);
    expect(css).toMatch(/\.rec-under>\.rec-tracks\{flex:1 0 auto\}/);
    expect(css).toMatch(/\.rec-slip\{[^}]*flex-wrap:wrap/);
    expect(css).toMatch(/\.rec-main\{[^}]*overflow:hidden auto/);
  });

  it("Move take start shows before anything is recorded, its buttons off", async () => {
    await ready();
    const group = screen.getByRole("group", { name: "Move take start" });
    for (const b of within(group).getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Playing a line before recording (DUB-26)", () => {
  it("Preview plays the line's cue with no take, and records nothing", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Preview/));
    expect(video().currentTime).toBe(7);
    expect(played).toContain(video());
    tick(10); tick(13.6);
    expect(s.mic.recording).toBe(false);
    expect(s.takes.saved).toHaveLength(0);
    expect(button(/^Record/)).toBeTruthy();
  });
});

describe("Stop (DUB-26)", () => {
  it("Stop while recording ends the take and keeps it", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(10.8);
    fireEvent.click(button(/^Stop/));
    await waitFor(() => expect(s.takes.saved).toHaveLength(1));
    expect(s.takes.saved[0]).toMatchObject({ line: "b", startMs: 10_000 });
    expect(button(/^Retake/)).toBeTruthy();
  });
});

describe("Your take's waveform (DUB-26)", () => {
  it("shows bars in the character's colour once there is a take", async () => {
    const s = await ready((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    await waitFor(() => expect(s.takes.calls).toContain("waveform b"));
    const track = document.querySelector('[data-track="take"]')!;
    await waitFor(() => expect([...track.querySelectorAll(".rec-wave-take > span")].some((b) => parseFloat((b as HTMLElement).style.height) > 2)).toBe(true));
    expect(root().style.getPropertyValue("--accent")).toBe("#E5484D");
  });

  it("peaks turn a recording into 50 loudness bytes a second", () => {
    const samples = new Float32Array(48_000).fill(0);
    samples.fill(0.5, 24_000);
    const p = peaks({ rate: 48_000, samples });
    expect(p.length).toBe(50);
    expect(p[0]).toBe(0);
    expect(p[49]).toBe(128);
  });
});

describe("The character you record (DUB-26)", () => {
  it("its colour is the primary colour and its name shows on the video and in the list", async () => {
    await ready();
    expect(current().textContent).toContain("Vela");
    expect(root().style.getPropertyValue("--accent")).toBe("#8B5CF6");
    expect(document.querySelector(".rec-stage")!.textContent).toContain("Vela");
    fireEvent.click(items()[1]);
    expect(root().style.getPropertyValue("--accent")).toBe("#E5484D");
    expect(document.querySelector(".rec-stage")!.textContent).toContain("Bolt");
    expect(items()[1].textContent).toContain("Bolt");
  });

  it("a Character filter shows one character's lines", async () => {
    await ready();
    const filter = screen.getByLabelText("Character");
    expect(optionsOf(filter)).toEqual(["All characters", "Vela", "Bolt"]);
    await choose(filter, "b");
    expect(items().map((b) => b.textContent)).toEqual([expect.stringContaining("Nobody touches")]);
    expect(current().textContent).toContain("Nobody touches");
  });

  it("with a character picked, Next line moves the filter on to the next character", async () => {
    const s = await ready((t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "c", "kept", 20_000); t.seed("p", "b", "recorded", 10_000); });
    const filter = () => screen.getByLabelText("Character");
    await choose(filter, "v");
    await choose(filter, "b");
    expect(current().textContent).toContain("Nobody touches");
    fireEvent.click(button(/^Finish\s*Enter$/));
    await waitFor(() => expect(s.done).toHaveBeenCalled());
  });

  it("Next line keeps to the same character, then moves on with the filter", async () => {
    const s = await ready((t) => t.seed("p", "a", "recorded", 1_200));
    const filter = () => screen.getByLabelText("Character");
    await choose(filter, "v");
    expect(current().textContent).toContain("Hold the course");
    fireEvent.click(button(/^Next line/));
    await waitFor(() => expect(current().textContent).toContain("Seal it"));
    fireEvent.click(button(/^Record/));
    tick(17); tick(20); tick(22.5);
    await waitFor(() => expect(s.takes.saved).toHaveLength(1));
    fireEvent.click(button(/^Next line/));
    await waitFor(() => expect((filter() as HTMLButtonElement).value).toBe("b"));
    expect(current().textContent).toContain("Nobody touches");
  });
});

describe("Line status dots (Jakub, 17 Dec 01:14)", () => {
  it("each line's dot takes its own character's colour, not the picked line's", async () => {
    await ready();
    expect(current().textContent).toContain("Vela");
    // Bolt's line, while Vela's is picked.
    const bolt = items()[1];
    expect(bolt.style.getPropertyValue("--who")).toBe("#E5484D");
    expect(within(bolt).getByRole("img").closest(".rec-state")!.getAttribute("data-state")).toBe("todo");
    expect(css).toMatch(/\.rec-state:is\(\[data-state=todo\],\[data-state=recorded\]\)>\.status\{color:var\(--who\) !important\}/);
  });
});

describe("Subtitle and waveform (Jakub, 17 Dec 01:17)", () => {
  it("the subtitle on the tracks uses the character's colour", () => {
    expect(css).toMatch(/\.rec-sub\{[^}]*border:1px solid var\(--accent\)/);
    expect(css).toMatch(/\.rec-sub\{[^}]*background:color-mix\(in srgb,var\(--accent\)/);
  });

  it("the take's waveform has no box around it", () => {
    expect(css).not.toMatch(/\.rec-wave-take\{[^}]*border:1px/);
    expect(document.querySelector(".rec-take.rec-wave-take")).toBeNull();
  });

  it("the waveform draws live from the mic while recording", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10);
    act(() => s.mic.level!(0.8, 0.8));
    tick(10.2);
    act(() => s.mic.level!(0.2, 0.2));
    tick(10.4);
    // DUB-29 (Jakub, 17 Dec 03:51): bars like Original's, at rest until recorded; their height follows the mic.
    const hs = [...document.querySelectorAll('[data-track="take"] [data-live] > span')].map((b) => (b as HTMLElement).style.height);
    expect(new Set(hs).size).toBeGreaterThan(2);
  });

  it("a retake draws live too, in place of the old take", async () => {
    const s = await ready((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    fireEvent.click(await retake());
    tick(7); tick(10);
    act(() => s.mic.level!(0.5, 0.5));
    tick(10.2);
    expect([...document.querySelectorAll('[data-track="take"] [data-live] > span')].some((b) => parseFloat((b as HTMLElement).style.height) > 2)).toBe(true);
  });
});

describe("Arrow keys (DUB-26)", () => {
  it("Down and Up move between the lines in the list", async () => {
    await ready();
    expect(current().textContent).toContain("Hold the course");
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(current().textContent).toContain("Nobody touches");
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(current().textContent).toContain("Seal it");
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(current().textContent).toContain("Seal it");
    fireEvent.keyDown(document.body, { key: "ArrowUp" });
    expect(current().textContent).toContain("Nobody touches");
  });
});

describe("Leaving Record (DUB-26)", () => {
  async function dubAlone() {
    const d = desktop();
    const p = parts();
    d.projects.rows = [PILOT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={{ ...d.platform, takes: p.takes, mic: p.mic }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await waitFor(() => expect(items()).toHaveLength(3));
    return d;
  }

  // The footer's Host a party button went (Jakub, 17 Dec 01:19): the title bar's Back does it.
  it("dubbing alone: Back in the title bar asks, then goes back", async () => {
    await dubAlone();
    fireEvent.click(button("Back"));
    const ask = screen.getByRole("alertdialog", { name: "Stop dubbing?" });
    expect(ask.textContent).toContain("The game ends and its takes are lost.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(items()).toHaveLength(3);
    fireEvent.click(button("Back"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop dubbing" }));
    await screen.findByRole("button", { name: "Start recording" });
    expect(screen.queryByRole("navigation", { name: "Your lines" })).toBeNull();
  });

  it("dubbing alone: switching tabs asks too", async () => {
    await dubAlone();
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.getByRole("alertdialog", { name: "Stop dubbing?" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop dubbing" }));
    await screen.findByRole("heading", { level: 1, name: "Projects" });
  });

  it("hosting: leaving the recording asks, then cancels the game for everyone", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [PILOT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "p");
    await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [{ peer: 1, name: "Ola", device: "desktop", connected: true }], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 2, failed: 0, total: 2 }, kept: 0 },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 },
    ] }));
    const go = screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await screen.findByRole("row", { name: /Vela/ });
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    // DUB-62: it's a cancel, not an end; the players go back to the lobby, not to Result.
    const ask = screen.getByRole("alertdialog", { name: "Cancel the game?" });
    expect(ask.textContent).toContain("The game ends and its takes are lost. Ola goes back to the lobby.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel the game" }));
    await waitFor(() => expect(d.host.cancels).toBe(1));
    expect(d.host.recordingEnds).toBe(0);
    await screen.findByRole("heading", { level: 1, name: "Projects" });
  });

  it("playing: leaving the recording asks, then leaves the party", async () => {
    const d = desktopPlayer();
    d.player.clipFiles = [{ line: { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" }, leadMs: 2000, url: "asset://clips/2.mp4" }];
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Jakub", me: 1, hostName: "Marek", people: [], recording: true, roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Jakub" }] }));
    // Progress first (Jakub, 18 Dec 12:52, DUB-38).
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await screen.findAllByText("Go");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    const ask = screen.getByRole("alertdialog", { name: "Leave the party?" });
    expect(ask.textContent).toContain("The recording is still going on. You leave it and the party.");
    fireEvent.click(within(ask).getByRole("button", { name: "Leave the party" }));
    await waitFor(() => expect(d.player.leaves).toBe(1));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
  });
});

describe("Splitter styles (DUB-26)", () => {
  it("the take waveform uses the primary colour", () => {
    expect(css).toMatch(/\.rec-wave-take>span\{[^}]*background:var\(--accent\)/);
  });
});
