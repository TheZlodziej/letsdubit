// DUB-29 (Jakub, 17 Dec 03:20): "lines editor right click move to > {person}|{new character ...}", "live waveform is
// trash in dubbing", "Let user change where the take starts (move the lines a bit forward or backward ...)", "Be able
// to move the headpoint to different timestamp during the preview in dubbing", "Stop preview before it ends",
// "filter should not be part of the scroll", "current line should be focused every time we switch to next one",
// "let completely mute original sound in dubbed fragments".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

if (!("PointerEvent" in globalThis)) {
  (globalThis as Record<string, unknown>).PointerEvent = class extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; }
  };
}

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
  lines: [
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." },
    { id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it and keep moving." },
  ],
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Editor: Move to (DUB-29)", () => {
  async function openEditor() {
    const d = desktop();
    d.projects.rows = [PILOT];
    d.projects.scripts.p = structuredClone(SCRIPT);
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    await waitFor(() => expect(rows()).toHaveLength(3));
    return d;
  }
  const rows = () => within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option");
  const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).queryAllByRole("option");

  it("right-clicking a line offers Move to › each other character and New character…", async () => {
    await openEditor();
    fireEvent.contextMenu(rows()[0], { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to" }));
    const sub = screen.getByRole("menu", { name: "Move to" });
    expect(within(sub).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["New character…", "Bolt"]); // New character… first: there may be many characters (Jakub, 17 Dec 03:37).
    fireEvent.click(within(sub).getByRole("menuitem", { name: "Bolt" }));
    await waitFor(() => expect(rows()[0].textContent).toContain("Bolt"));
  });

  it("each character in Move to shows a square in its colour, not an icon (Jakub, 17 Dec 03:37)", async () => {
    await openEditor();
    fireEvent.contextMenu(rows()[0], { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to" }));
    const bolt = within(screen.getByRole("menu", { name: "Move to" })).getByRole("menuitem", { name: "Bolt" });
    expect(bolt.querySelector("svg")).toBeNull();
    expect((bolt.querySelector(".menu-swatch") as HTMLElement).style.background).toBe("rgb(229, 72, 77)");
    expect(css).toMatch(/\.menu-swatch\{[^}]*width:12px[^}]*height:12px/);
  });

  it("the line's Character picker: the name in plain text with a colour square, and the same in its list (Jakub, 17 Dec 03:42)", async () => {
    await openEditor();
    fireEvent.click(rows()[1]);
    const form = screen.getByRole("region", { name: "Selected line" });
    const pick = within(form).getByRole("button", { name: "Character" });
    expect(pick.getAttribute("aria-haspopup")).toBe("menu");
    expect(pick.textContent).toBe("Bolt");
    expect(pick.style.color).toBe("");
    expect((pick.querySelector(".menu-swatch") as HTMLElement).style.background).toBe("rgb(229, 72, 77)");
    fireEvent.click(pick);
    const menu = screen.getByRole("menu", { name: "Character" });
    const opts = within(menu).getAllByRole("menuitem");
    expect(opts.map((o) => o.textContent)).toEqual(["Nobody", "Vela", "Bolt"]);
    expect((opts[1].querySelector(".menu-swatch") as HTMLElement).style.background).toBe("rgb(139, 92, 246)");
    expect(opts[1].style.color).toBe("");
    fireEvent.click(opts[1]);
    await waitFor(() => expect(rows()[1].textContent).toContain("Vela"));
    expect(within(form).getByRole("button", { name: "Character" }).textContent).toBe("Vela");
  });

  it("New character… makes one, moves the line to it and opens its name", async () => {
    await openEditor();
    fireEvent.contextMenu(rows()[2], { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Move to" })).getByRole("menuitem", { name: "New character…" }));
    await waitFor(() => expect(chars()).toHaveLength(3));
    const name = within(chars()[2]).getByRole("textbox") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Rook" } });
    fireEvent.keyDown(name, { key: "Enter" });
    await waitFor(() => expect(rows()[2].textContent).toContain("Rook"));
  });

  it("the timeline's line menu has Move to as well", async () => {
    await openEditor();
    const block = document.querySelector(".tl-block") as HTMLElement;
    fireEvent.contextMenu(block, { clientX: 50, clientY: 50 });
    expect(screen.getByRole("menuitem", { name: "Move to" })).toBeTruthy();
  });
});

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

async function ready(seed?: (t: FakeTakes) => void) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = structuredClone(SCRIPT);
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}} />);
  await waitFor(() => expect(items()).toHaveLength(3));
  return { projects, takes, mic };
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const list = () => screen.getByRole("navigation", { name: "Your lines" });
const items = () => within(list()).getAllByRole("button");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const area = (track: string) => {
  const a = document.querySelector(`[data-track="${track}"] .ar`) as HTMLElement;
  a.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 44, right: 1000, bottom: 44, x: 0, y: 0, toJSON: () => ({}) });
  return a;
};

describe("Record: Stop and jump during a preview (DUB-29)", () => {
  it("Stop shows while previewing and ends the preview", async () => {
    await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Preview/));
    tick(8);
    fireEvent.click(button(/^Stop/));
    expect(button(/^Preview/).disabled).toBe(false);
    expect(video().currentTime).toBe(10);
  });

  it("pressing the tracks moves the playhead, and the take carries on from there", async () => {
    await ready((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
    // Line b's cue runs 7 s to 13 s: the middle of the tracks is 10 s.
    fireEvent.click(button(/^Preview/));
    tick(7); tick(10.5);
    fireEvent.pointerDown(area("original"), { clientX: 750, pointerId: 1 });
    expect(video().currentTime).toBe(11.5);
    tick(11.5);
    const take = document.querySelector("audio[data-take]") as HTMLAudioElement;
    expect(take.currentTime).toBeCloseTo(1.5);
    expect(button(/^Stop/)).toBeTruthy();
  });
});

describe("Record: the line list (DUB-29)", () => {
  it("the header and Character filter stay put; only the lines scroll", async () => {
    await ready();
    const rowsBox = items()[0].parentElement!;
    expect(rowsBox.className).toBe("rec-rows");
    expect(rowsBox.contains(screen.getByRole("combobox", { name: "Character" }))).toBe(false);
    expect(css).toMatch(/\.rec-rows\{[^}]*overflow-y:auto/);
    expect(css).not.toMatch(/\.rec-lines\{[^}]*overflow-y:auto/);
  });

  it("the current line scrolls into view whenever it changes", async () => {
    const seen: string[] = [];
    // jsdom has none.
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) { seen.push(this.textContent ?? ""); });
    await ready();
    seen.length = 0;
    fireEvent.keyDown(window, { key: "ArrowDown" });
    await waitFor(() => expect(seen.at(-1)).toContain("Nobody touches the map"));
  });
});

describe("Record: mute the original (DUB-29)", () => {
  it("a Mute switch on the Original track silences it during your line", async () => {
    await ready((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Preview/));
    tick(7); tick(10.5);
    expect(video().volume).toBe(0.3);
    fireEvent.click(screen.getByRole("switch", { name: "Mute the original" }));
    tick(10.6);
    expect(video().volume).toBe(0);
    // Before the line it plays as usual.
    fireEvent.pointerDown(area("original"), { clientX: 100, pointerId: 1 });
    tick(7.6);
    expect(video().volume).toBe(1);
  });
});

describe("Record: the line's start and end (DUB-29)", () => {
  it("the subtitle has Line start and Line end handles; arrows move them 0.1 s and save the script", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    const start = screen.getByRole("slider", { name: "Line start" });
    expect(start.getAttribute("aria-valuetext")).toBe("0:10.0");
    fireEvent.keyDown(start, { key: "ArrowLeft" });
    await waitFor(() => expect(s.projects.saved.at(-1)?.lines.find((l) => l.id === "b")?.startMs).toBe(9_900));
    expect(screen.getByRole("slider", { name: "Line start" }).getAttribute("aria-valuetext")).toBe("0:09.9");
    // The arrows on a handle don't switch lines.
    expect(items()[1].getAttribute("aria-current")).toBe("step");
    fireEvent.keyDown(screen.getByRole("slider", { name: "Line end" }), { key: "ArrowRight" });
    await waitFor(() => expect(s.projects.saved.at(-1)?.lines.find((l) => l.id === "b")?.endMs).toBe(12_100));
  });

  it("dragging a handle moves it and saves once you let go", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    const sub = area("subtitles");
    const end = screen.getByRole("slider", { name: "Line end" });
    // 7 s to 13 s over 1000 px: 6 ms a pixel. 12 s is at 833 px; 900 px is 12.4 s.
    fireEvent.pointerDown(end, { clientX: 833, pointerId: 1 });
    fireEvent.pointerMove(end, { clientX: 900, pointerId: 1, buttons: 1 });
    fireEvent.pointerUp(end, { clientX: 900, pointerId: 1 });
    expect(sub).toBeTruthy();
    await waitFor(() => expect(s.projects.saved.at(-1)?.lines.find((l) => l.id === "b")?.endMs).toBe(12_400));
    expect(s.projects.saved).toHaveLength(1);
  });

  it("a player in someone else's party gets no handles (the host owns the lines)", async () => {
    const projects = new FakeProjects();
    projects.scripts.p = structuredClone(SCRIPT);
    const takes = new FakeTakes();
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} onSettings={() => {}}
      clips={(id) => ({ url: `clip://${id}`, leadMs: 3000 })} />);
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(screen.queryByRole("slider", { name: "Line start" })).toBeNull();
  });
});

describe("Record: the take's waveform (DUB-29)", () => {
  it("live, it's one smooth shape placed by time, the same kind as a saved take", async () => {
    const { mic } = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10);
    act(() => mic.level!(0.8));
    tick(10.3);
    act(() => mic.level!(0.2));
    tick(10.6);
    const live = document.querySelector('[data-track="take"] [data-live]') as SVGElement;
    expect(live.tagName.toLowerCase()).toBe("svg");
    const d = live.querySelector("path")!.getAttribute("d")!;
    // From the line's start (10 s is half way through 7 s to 13 s, x = 500 of 1000) to now (10.6 s, x = 600).
    expect(d.startsWith("M500,")).toBe(true);
    expect(d).toContain("L600,");
  });

  it("a saved take is drawn the same way", async () => {
    await ready((t) => t.seed("p", "b", "recorded", 10_000));
    fireEvent.click(items()[1]);
    await waitFor(() => expect(document.querySelector('[data-track="take"] svg.rec-wave-take path')).toBeTruthy());
    expect(css).toMatch(/\.rec-wave-take path\{[^}]*fill:var\(--primary\)/);
  });
});
