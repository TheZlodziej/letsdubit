// DUB-8: the line editor. Jakub (14 Dec): "Im not able to add characters or lines on my own", "There is no timeline".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import {
  addCharacter, addLine, clock, moveLine, nextColour, PALETTE, parseClock, removeCharacter, setIn, setOut,
} from "../../client/ui/src/features/editor/script";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

// jsdom has no PointerEvent: without it the drags below carry no clientX.
if (!("PointerEvent" in globalThis)) {
  (globalThis as Record<string, unknown>).PointerEvent = class extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; }
  };
}

const ready = (id: string, name: string, lengthMs = 20_000): Project => ({ id, name, lengthMs, editedMs: Date.now(), state: "ready", percent: null });

async function openEditor(script?: Script) {
  const d = desktop();
  d.projects.rows = [ready("p", "Pilot")];
  if (script) d.projects.scripts.p = script;
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
  return d;
}

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: PALETTE[0] }, { id: "b", name: "Bolt", colour: PALETTE[1] }],
  lines: [
    { id: "1", character: "v", startMs: 1000, endMs: 3000, text: "Hold the course, Bolt." },
    { id: "2", character: "b", startMs: 4000, endMs: 6500, text: "The engines won't take it!" },
    { id: "3", character: null, startMs: 8000, endMs: 9000, text: "Ha!" },
  ],
};

const lines = () => within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option");
const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).queryAllByRole("option");
const seekTo = (ms: number) => act(() => {
  const v = screen.getByLabelText("Pilot video") as HTMLVideoElement;
  v.currentTime = ms / 1000;
  v.dispatchEvent(new Event("timeupdate"));
});

describe("Line editor draft (DUB-8)", () => {
  it("writes and reads times", () => {
    expect(clock(12_400)).toBe("0:12.4");
    expect(clock(3_723_000)).toBe("1:02:03.0");
    expect(parseClock("0:12.4")).toBe(12_400);
    expect(parseClock("12.4")).toBe(12_400);
    expect(parseClock("1:02:03.5")).toBe(3_723_500);
    expect(parseClock("75")).toBe(75_000);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("soon")).toBeNull();
  });

  it("adds characters with free names and colours; removing one keeps its lines, said by nobody", () => {
    let [s, a] = addCharacter({ characters: [], lines: [] }, "a");
    expect(a).toEqual({ id: "a", name: "Character 1", colour: PALETTE[0] });
    s = { ...s, characters: [...s.characters, { id: "x", name: "character 3", colour: PALETTE[2] }] };
    const [, b] = addCharacter(s, "b");
    expect([b.name, b.colour]).toEqual(["Character 2", PALETTE[1]]);
    expect(nextColour(s, "a").characters[0].colour).toBe(PALETTE[1]);
    expect(removeCharacter(SCRIPT, "v").lines.map((l) => l.character)).toEqual([null, "b", null]);
  });

  it("keeps lines inside the video, 0.2 s long at least, sorted by In", () => {
    const [s, l] = addLine(SCRIPT, 19_500, 20_000, "v", "n")!;
    expect([l.startMs, l.endMs]).toEqual([18_000, 20_000]);
    expect(s.lines.map((x) => x.id)).toEqual(["1", "2", "3", "n"]);
    expect(addLine(SCRIPT, 0, 100, null)).toBeNull();
    expect(setIn(SCRIPT, "1", 2900).lines[0].startMs).toBe(2800);
    expect(setOut(SCRIPT, "1", 99_000, 20_000).lines[0].endMs).toBe(20_000);
    expect(setOut(SCRIPT, "1", 0, 20_000).lines[0].endMs).toBe(1200);
    const moved = moveLine(SCRIPT, "1", 30_000, 20_000);
    expect(moved.lines.map((x) => x.id)).toEqual(["2", "3", "1"]);
    expect(moved.lines[2]).toMatchObject({ startMs: 18_000, endMs: 20_000 });
    expect(moveLine(SCRIPT, "2", -500, 20_000).lines[0]).toMatchObject({ id: "2", startMs: 0, endMs: 2500 });
  });
});

describe("Line editor (DUB-8)", () => {
  it("\"Im not able to add characters\": Add makes Character 1, ready to rename, and the name and colour show everywhere", async () => {
    const d = await openEditor();
    expect(screen.getByText("No characters yet. Press Add to make one.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add character" }));
    const field = screen.getByLabelText("Character name") as HTMLInputElement;
    expect(field.value).toBe("Character 1");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Vela" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(chars().map((c) => c.textContent)).toEqual(["1Vela"]);
    expect(screen.getByText("Vela", { selector: ".tl-label" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change colour of Vela" }));
    expect((screen.getByText("Vela", { selector: ".tl-label" }) as HTMLElement).style.color).not.toBe("");
    expect(screen.getByText("Not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].characters).toEqual([expect.objectContaining({ name: "Vela", colour: PALETTE[1] })]);
    expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("\"…or lines on my own\": Add puts a 2 s line at the playhead for the picked character, and it can be edited", async () => {
    const d = await openEditor({ characters: SCRIPT.characters, lines: [] });
    fireEvent.click(chars()[1]);
    seekTo(12_400);
    expect(screen.getByText("0:12.4", { selector: "[data-time]" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(lines().map((l) => l.textContent)).toEqual(["10:12.4BoltNo text"]);
    const form = screen.getByRole("region", { name: "Selected line" });
    expect(within(form).getByRole("heading", { name: "Line 1" })).toBeTruthy();
    fireEvent.change(within(form).getByLabelText("Text"), { target: { value: "Captain!" } });
    fireEvent.change(within(form).getByLabelText("Character"), { target: { value: "v" } });
    const out = within(form).getByLabelText("Out") as HTMLInputElement;
    expect(out.value).toBe("0:14.4");
    fireEvent.change(out, { target: { value: "0:15" } });
    fireEvent.keyDown(out, { key: "Enter" });
    expect(within(form).getByText("2.6 s")).toBeTruthy();
    fireEvent.keyDown(within(form).getByLabelText("In"), { key: "ArrowDown" });
    expect((within(form).getByLabelText("In") as HTMLInputElement).value).toBe("0:12.3");
    fireEvent.change(within(form).getByLabelText("In"), { target: { value: "later" } });
    fireEvent.blur(within(form).getByLabelText("In"));
    expect(within(form).getByText("Type a time like 1:23.4")).toBeTruthy();
    seekTo(13_000);
    fireEvent.click(within(form).getByRole("button", { name: "Set In to playhead" }));
    expect((within(form).getByLabelText("In") as HTMLInputElement).value).toBe("0:13.0");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].lines).toEqual([{ id: expect.any(String), character: "v", startMs: 13_000, endMs: 15_000, text: "Captain!" }]);
  });

  it("picking a line moves the video there; Previous and Next walk the lines; Remove line picks the next", async () => {
    await openEditor(SCRIPT);
    const video = screen.getByLabelText("Pilot video") as HTMLVideoElement;
    fireEvent.click(lines()[1]);
    expect(video.currentTime).toBe(4);
    expect(screen.getByText("The engines won't take it!", { selector: ".stage-sub" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("region", { name: "Selected line" })).getByRole("button", { name: "Next line" }));
    expect(lines()[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Remove line" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "bolt" } });
    expect(lines().map((l) => l.textContent?.slice(0, 1))).toEqual(["1", "2"]);
  });

  it("removing a character with lines asks first, and its lines become nobody's", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(chars()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Remove character" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove Vela?" });
    expect(ask.textContent).toContain("Vela says 1 lines");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove character" }));
    expect(chars().map((c) => c.textContent)).toEqual(["1Bolt"]);
    expect(lines()[0].textContent).toContain("Nobody");
  });

  it("\"There is no timeline\": a track per character and Unassigned, a block per line, and the playhead", async () => {
    await openEditor(SCRIPT);
    const tl = screen.getByRole("region", { name: "Timeline" });
    expect([...tl.querySelectorAll("[data-lane]")].map((l) => l.getAttribute("data-lane"))).toEqual(["Vela", "Bolt", "Unassigned"]);
    const lane = (n: string) => tl.querySelector(`[data-lane="${n}"]`) as HTMLElement;
    expect(within(lane("Bolt")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Line at 0:04.0: The engines won't take it!"]);
    const block = within(lane("Vela")).getByRole("button");
    expect([block.style.left, block.style.width]).toEqual(["40px", "80px"]);
    seekTo(5000);
    expect((tl.querySelector("[data-playhead]") as HTMLElement).style.left).toBe(`${140 + 200}px`);
    fireEvent.change(within(tl).getByLabelText("Zoom"), { target: { value: "80" } });
    expect(block.style.width).toBe("160px");
  });

  it("the timeline: click empty space seeks, click a block picks it, drag moves it, drag an edge sets In or Out", async () => {
    await openEditor(SCRIPT);
    const tl = screen.getByRole("region", { name: "Timeline" });
    const track = (tl.querySelector('[data-lane="Vela"] > div') as HTMLElement);
    track.getBoundingClientRect = () => ({ left: 100, right: 900, top: 0, bottom: 24, width: 800, height: 24, x: 100, y: 0, toJSON() {} });
    fireEvent.click(track, { clientX: 100 + 300 });
    expect(screen.getByText("0:07.5", { selector: "[data-time]" })).toBeTruthy();

    const block = () => within(tl.querySelector('[data-lane="Vela"]') as HTMLElement).getByRole("button");
    const rect = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 24, width, height: 24, x: left, y: 0, toJSON() {} });
    block().getBoundingClientRect = rect(140, 80);
    fireEvent.pointerDown(block(), { clientX: 180, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 180, pointerId: 1 });
    expect(block().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "Line 1" })).toBeTruthy();

    fireEvent.pointerDown(block(), { clientX: 180, pointerId: 1 });
    fireEvent.pointerMove(block(), { clientX: 260, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 260, pointerId: 1 });
    expect((screen.getByLabelText("In") as HTMLInputElement).value).toBe("0:03.0");
    expect((screen.getByLabelText("Out") as HTMLInputElement).value).toBe("0:05.0");

    block().getBoundingClientRect = rect(220, 80);
    fireEvent.pointerDown(block(), { clientX: 298, pointerId: 1 });
    fireEvent.pointerMove(block(), { clientX: 338, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 338, pointerId: 1 });
    expect((screen.getByLabelText("Out") as HTMLInputElement).value).toBe("0:06.0");
    fireEvent.pointerDown(block(), { clientX: 221, pointerId: 1 });
    fireEvent.pointerMove(block(), { clientX: 181, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 181, pointerId: 1 });
    expect((screen.getByLabelText("In") as HTMLInputElement).value).toBe("0:02.0");
  });

  it("Discard brings the saved script back; a refused save shows why and stays unsaved", async () => {
    const d = await openEditor(SCRIPT);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(lines()).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    d.projects.failSave = "Two characters are called Vela";
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Two characters are called Vela");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("Space plays and pauses; I and O set In and Out at the playhead", async () => {
    await openEditor(SCRIPT);
    const video = screen.getByLabelText("Pilot video") as HTMLVideoElement;
    let played = 0;
    video.play = async () => { played++; };
    Object.defineProperty(video, "paused", { configurable: true, get: () => played === 0 });
    fireEvent.keyDown(document.body, { key: " " });
    expect(played).toBe(1);
    fireEvent.click(lines()[0]);
    seekTo(1500);
    fireEvent.keyDown(document.body, { key: "i" });
    seekTo(3500);
    fireEvent.keyDown(document.body, { key: "o" });
    expect((screen.getByLabelText("In") as HTMLInputElement).value).toBe("0:01.5");
    expect((screen.getByLabelText("Out") as HTMLInputElement).value).toBe("0:03.5");
  });

  it("Projects shows each project's character and line counts after a save", async () => {
    const d = await openEditor(SCRIPT);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved", undefined, { timeout: 4000 });
    expect(d.projects.saved).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" }, { timeout: 4000 })).closest(".tr") as HTMLElement;
    expect(row.querySelector('[data-count="characters"]')?.textContent).toBe("2");
    expect(row.querySelector('[data-count="lines"]')?.textContent).toBe("4");
  });

  it("timeline blocks take the character's colour; the picked one is filled (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-block\{[^}]*border:1px solid var\(--c\)/);
    expect(css).toMatch(/\.tl-block\[aria-pressed="true"\]\{[^}]*background:var\(--c\)/);
  });
});

describe("Line editor layout (stylesheet rules)", () => {
  // In the first real-app check the 16:9 video pushed its controls and the selected line out of an 800 px window.
  it("the video takes a fixed share of the side, so its controls and the selected line stay in view", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const stage = css.match(/\.stage\{[^}]*\}/)?.[0] ?? "";
    expect(stage).toMatch(/flex:0 0 40%/);
    expect(stage).not.toMatch(/aspect-ratio/);
    expect(css).toMatch(/\.ed-side-body\{[^}]*flex:1;min-height:0;overflow-y:auto/);
  });
});
