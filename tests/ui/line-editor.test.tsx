// DUB-8: the line editor. Jakub (14 Dec): "Im not able to add characters or lines on my own", "There is no timeline".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import {
  addCharacter, addLine, clock, moveLine, PALETTE, parseClock, removeCharacter, setIn, setOut,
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
    expect(a).toEqual({ id: "a", name: "Person 1", colour: PALETTE[0] });
    s = { ...s, characters: [...s.characters, { id: "x", name: "character 3", colour: PALETTE[2] }] };
    const [, b] = addCharacter(s, "b");
    expect([b.name, b.colour]).toEqual(["Person 2", PALETTE[1]]);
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
  it("\"Im not able to add characters\": Add makes Person 1, ready to rename, and the name and colour show everywhere", async () => {
    const d = await openEditor();
    expect(screen.getByText("No characters yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add character" }));
    const field = screen.getByLabelText("Character name") as HTMLInputElement;
    expect(field.value).toBe("Person 1");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Vela" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(chars().map((c) => c.textContent)).toEqual(["1VelaNo lines"]);
    const label = () => document.querySelector('[data-lane="Vela"] .tl-label') as HTMLElement;
    expect(label().textContent).toBe("Vela");
    fireEvent.change(screen.getByLabelText("Colour of Vela"), { target: { value: "#e6579f" } });
    expect(label().style.getPropertyValue("--who")).toBe("#E6579F");
    expect(screen.getByText("Not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].characters).toEqual([expect.objectContaining({ name: "Vela", colour: PALETTE[1] })]);
    expect(await screen.findByText("Successfully saved.")).toBeTruthy();
  });

  it("\"…or lines on my own\": Add puts a 2 s line at the playhead for the picked character, and it can be edited", async () => {
    const d = await openEditor({ characters: SCRIPT.characters, lines: [] });
    fireEvent.click(chars()[1]);
    seekTo(12_400);
    expect(screen.getByText("0:12.4", { selector: "[data-time]" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(lines().map((l) => l.textContent)).toEqual(["10:12.4BoltNo text"]);
    const form = screen.getByRole("region", { name: "Selected line" });
    expect(lines()[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.change(within(form).getByLabelText("Text"), { target: { value: "Captain!" } });
    // DUB-29: our own list, so it can show colour squares (Jakub, 17 Dec 03:42).
    await choose(within(form).getByLabelText("Character"), "v");
    const out = within(form).getByLabelText("End") as HTMLInputElement;
    expect(out.value).toBe("0:14.4");
    fireEvent.change(out, { target: { value: "0:15" } });
    fireEvent.keyDown(out, { key: "Enter" });
    expect(form.querySelector("[data-duration]")).toBeNull();
    fireEvent.keyDown(within(form).getByLabelText("Start"), { key: "ArrowDown" });
    expect((within(form).getByLabelText("Start") as HTMLInputElement).value).toBe("0:12.3");
    fireEvent.change(within(form).getByLabelText("Start"), { target: { value: "later" } });
    fireEvent.blur(within(form).getByLabelText("Start"));
    expect(within(form).getByText("Type a time like 1:23.4.")).toBeTruthy();
    seekTo(13_000);
    // The keys stay I and O under the new names (DUB-165).
    expect(within(form).getByRole("button", { name: "Set Start to playhead" }).title).toBe("Set Start to playhead (I)");
    expect(within(form).getByRole("button", { name: "Set End to playhead" }).title).toBe("Set End to playhead (O)");
    fireEvent.click(within(form).getByRole("button", { name: "Set Start to playhead" }));
    expect((within(form).getByLabelText("Start") as HTMLInputElement).value).toBe("0:13.0");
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
    fireEvent.click(screen.getByRole("button", { name: "Next line" }));
    expect(lines()[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Remove line" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "bolt" } });
    expect(lines().map((l) => l.textContent?.slice(0, 1))).toEqual(["1", "2"]);
  });

  it("removing a character with lines asks first, and its lines become unassigned", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(chars()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Remove character" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove Vela?" });
    expect(ask.textContent).toContain("Vela says 1 line.");
    // "highlight unassigned ... so people know that unassigned is a role" (Jakub, 17 Dec 12:33).
    const tag = ask.querySelector(".role-tag[data-role=unassigned]") as HTMLElement;
    expect(tag.textContent).toBe("Unassigned");
    expect((tag.querySelector(".menu-swatch") as HTMLElement).style.background).toBe("var(--grey)");
    // "apply this rule to any popup/confirm dialog that mentions a character" (Jakub, 17 Dec 12:40).
    const vela = [...ask.querySelectorAll(".role-tag:not([data-role])")] as HTMLElement[];
    expect(vela.map((t) => t.textContent)).toEqual(["Vela"]);
    expect((vela[0].querySelector(".menu-swatch") as HTMLElement).style.background).not.toBe("");
    // "Do not apply that ... rules to dialog/popup titles. Only the content." (Jakub, 17 Dec 12:44)
    expect(ask.querySelector("h2")!.querySelector(".role-tag")).toBeNull();
    expect(ask.querySelector("h2")!.textContent).toBe("Remove Vela?");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove character" }));
    expect(chars().map((c) => c.textContent)).toEqual(["1Bolt"]);
    expect(lines()[0].textContent).toContain("Unassigned");
  });

  it("\"There is no timeline\": a track per character and Unassigned, a block per line, and the playhead", async () => {
    await openEditor(SCRIPT);
    const tl = screen.getByRole("region", { name: "Timeline" });
    expect([...tl.querySelectorAll("[data-lane]")].map((l) => l.getAttribute("data-lane"))).toEqual(["Original", "Vela", "Bolt", "Unassigned"]);
    const lane = (n: string) => tl.querySelector(`[data-lane="${n}"]`) as HTMLElement;
    const blocks = (n: string) => [...lane(n).querySelectorAll(".tl-block")] as HTMLElement[];
    expect(blocks("Bolt").map((b) => b.getAttribute("aria-label"))).toEqual(["Line at 0:04.0: The engines won't take it!"]);
    const block = blocks("Vela")[0];
    expect([block.style.left, block.style.width]).toEqual(["40px", "80px"]);
    seekTo(5000);
    expect((tl.querySelector("[data-playhead]") as HTMLElement).style.left).toBe(`${180 + 200}px`);
    fireEvent.change(within(tl).getByLabelText("Zoom"), { target: { value: "80" } });
    expect(block.style.width).toBe("160px");
  });

  it("the timeline: click empty space seeks, click a block picks it, drag moves it, drag an edge sets In or Out", async () => {
    await openEditor(SCRIPT);
    const tl = screen.getByRole("region", { name: "Timeline" });
    const track = (tl.querySelector('[data-lane="Vela"] [data-track]') as HTMLElement);
    track.getBoundingClientRect = () => ({ left: 100, right: 900, top: 0, bottom: 24, width: 800, height: 24, x: 100, y: 0, toJSON() {} });
    fireEvent.click(track, { clientX: 100 + 300 });
    expect(screen.getByText("0:07.5", { selector: "[data-time]" })).toBeTruthy();

    const block = () => tl.querySelector('[data-lane="Vela"] .tl-block') as HTMLElement;
    const rect = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 24, width, height: 24, x: left, y: 0, toJSON() {} });
    block().getBoundingClientRect = rect(140, 80);
    fireEvent.pointerDown(block(), { clientX: 180, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 180, pointerId: 1 });
    expect(block().getAttribute("aria-pressed")).toBe("true");
    expect(lines()[0].getAttribute("aria-selected")).toBe("true");

    fireEvent.click(within(tl).getByLabelText("Snap"));
    fireEvent.pointerDown(block(), { clientX: 180, pointerId: 1 });
    fireEvent.pointerMove(block(), { buttons: 1, clientX: 260, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 260, pointerId: 1 });
    expect((screen.getByLabelText("Start") as HTMLInputElement).value).toBe("0:03.0");
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:05.0");

    block().getBoundingClientRect = rect(220, 80);
    fireEvent.pointerDown(block(), { clientX: 298, pointerId: 1 });
    fireEvent.pointerMove(block(), { buttons: 1, clientX: 338, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 338, pointerId: 1 });
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:06.0");
    fireEvent.pointerDown(block(), { clientX: 221, pointerId: 1 });
    fireEvent.pointerMove(block(), { buttons: 1, clientX: 181, pointerId: 1 });
    fireEvent.pointerUp(block(), { clientX: 181, pointerId: 1 });
    expect((screen.getByLabelText("Start") as HTMLInputElement).value).toBe("0:02.0");
  });

  it("Discard brings the saved script back; a refused save shows why and stays unsaved", async () => {
    const d = await openEditor(SCRIPT);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(lines()).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    d.projects.failSave = "@character_twice\u001fname\u001fVela";
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Failed to save because two characters are called Vela.");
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
    expect((screen.getByLabelText("Start") as HTMLInputElement).value).toBe("0:01.5");
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:03.5");
  });

  it("Projects shows each project's character and line counts after a save", async () => {
    const d = await openEditor(SCRIPT);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Successfully saved.", undefined, { timeout: 4000 });
    expect(d.projects.saved).toHaveLength(1);
    // Let the editor tell the app it's saved (an effect) before leaving.
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" }, { timeout: 4000 })).closest(".tr") as HTMLElement;
    expect(row.querySelector('[data-count="characters"]')?.textContent).toBe("2");
    expect(row.querySelector('[data-count="lines"]')?.textContent).toBe("4");
  });

  it("timeline blocks take the character's colour; the picked one is fuller, with an outline (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-block\{[^}]*border:1px solid var\(--c\)/);
    expect(css).toMatch(/\.tl-block\[aria-pressed="true"\],\.tl-block\[data-ticked\]\{background:color-mix\(in srgb,var\(--c\) 42%/);
    expect(css).toMatch(/\.tl-block\[data-outline\]\{outline:2px solid var\(--accent\)/);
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

describe("Line editor feedback, round 2 (Jakub, 14 Dec)", () => {
  const tl = () => screen.getByRole("region", { name: "Timeline" });
  const lane = (n: string) => tl().querySelector(`[data-lane="${n}"]`) as HTMLElement;
  const rect = (left: number, width: number, top = 0) => () => ({ left, right: left + width, top, bottom: top + 24, width, height: 24, x: left, y: top, toJSON() {} });

  it("\"I dont like project's name edition in lines editor - remove it\"", async () => {
    await openEditor(SCRIPT);
    expect(screen.queryByLabelText("Project name")).toBeNull();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("\"No need for rename button for characters\": pressing the name renames it", async () => {
    await openEditor(SCRIPT);
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Rename Bolt" }));
    const field = screen.getByLabelText("Character name") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Captain Bolt" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(chars()[1].textContent).toContain("Captain Bolt");
  });

  it("\"I want color picker to change color of character\"", async () => {
    await openEditor(SCRIPT);
    const pickr = screen.getByLabelText("Colour of Vela") as HTMLInputElement;
    expect(pickr.type).toBe("color");
    fireEvent.change(pickr, { target: { value: "#00ff88" } });
    expect((lane("Vela").querySelector(".tl-block") as HTMLElement).style.getPropertyValue("--c")).toBe("#00FF88");
  });

  it("\"no splitters\": the lines panel, characters table and timeline resize by dragging or arrow keys, and stay that size", async () => {
    await openEditor(SCRIPT);
    const bar = screen.getByRole("separator", { name: "Resize lines panel" });
    fireEvent.pointerDown(bar, { clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(bar, { buttons: 1, clientX: 600, pointerId: 1 });
    fireEvent.pointerUp(bar, { clientX: 600, pointerId: 1 });
    expect(bar.getAttribute("aria-valuenow")).toBe("660");
    expect((document.querySelector(".editor-body") as HTMLElement).style.gridTemplateColumns).toBe("minmax(min(300px, 100% - 481px), 660px) 1px minmax(480px, 1fr)");
    const timeline = screen.getByRole("separator", { name: "Resize timeline" });
    fireEvent.keyDown(timeline, { key: "ArrowUp" });
    expect(timeline.getAttribute("aria-valuenow")).toBe("256");
    const table = screen.getByRole("separator", { name: "Resize characters table" });
    fireEvent.keyDown(table, { key: "ArrowUp" });
    // 184 by default since B32 (three rows show), so 168 after one step.
    expect(table.getAttribute("aria-valuenow")).toBe("168");
    expect(JSON.parse(localStorage.getItem("letsdubit.editor.sizes")!)).toEqual({ w: 660, ch: 168, tl: 256, vid: 300 });
    localStorage.removeItem("letsdubit.editor.sizes");
  });

  it("\"no lines merging\": Merge joins a line with the next; Split at playhead, on the timeline, cuts it", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    // The next line is Bolt's: asked first (DUB-165).
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Merge" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[0].textContent).toContain("Hold the course, Bolt. The engines won't take it!");
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:06.5");
    seekTo(2000);
    fireEvent.contextMenu(tl().querySelector(".tl-block")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Split at playhead" }));
    expect(lines()).toHaveLength(3);
    expect(lines().map((l) => l.textContent?.slice(1, 7))).toEqual(["0:01.0", "0:02.0", "0:08.0"]);
  });

  it("\"ctrl+scroll on timeline should change zoom level\"", async () => {
    await openEditor(SCRIPT);
    const zoom = within(tl()).getByLabelText("Zoom") as HTMLInputElement;
    const tracks = within(tl()).getByLabelText("Timeline tracks");
    fireEvent.wheel(tracks, { deltaY: -100, ctrlKey: true });
    expect(zoom.value).toBe("50");
    fireEvent.wheel(tracks, { deltaY: 100, ctrlKey: true });
    fireEvent.wheel(tracks, { deltaY: 100, ctrlKey: true });
    expect(zoom.value).toBe("32");
    fireEvent.wheel(tracks, { deltaY: 100 });
    expect(zoom.value).toBe("32");
  });

  it("\"add line ... by clicking on the timeline (custom context menu)\": right-click a track to add a line there; double-click works too", async () => {
    await openEditor(SCRIPT);
    const track = lane("Bolt").querySelector("[data-track]") as HTMLElement;
    track.getBoundingClientRect = rect(100, 800);
    fireEvent.contextMenu(track, { clientX: 100 + 12 * 40, clientY: 5 });
    const menu = screen.getByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Add line here for Bolt" }));
    expect(lines()).toHaveLength(4);
    expect(lines()[3].textContent).toMatch(/^40:12\.0Bolt/);
    fireEvent.doubleClick(lane("Unassigned").querySelector("[data-track]") as HTMLElement, { clientX: 0 });
    expect(lines()).toHaveLength(5);
  });

  it("right-click a line: Play, Split at playhead, Merge with next, Remove", async () => {
    await openEditor(SCRIPT);
    const block = lane("Bolt").querySelector(".tl-block") as HTMLElement;
    fireEvent.contextMenu(block, { clientX: 300, clientY: 300 });
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Play line", "Move to", "Duplicate line", "Split at playhead", "Merge with next line", "Remove line"]); // Move to: DUB-29.
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove line" }));
    expect(lines()).toHaveLength(2);
  });

  it("\"…and move them … drag and drop\": dragging a block down onto another track gives the line to that character", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(within(tl()).getByLabelText("Snap"));
    const block = lane("Vela").querySelector(".tl-block") as HTMLElement;
    block.getBoundingClientRect = rect(140, 80);
    fireEvent.pointerDown(block, { clientX: 180, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(block, { buttons: 1, clientX: 220, clientY: 132, pointerId: 1 });
    fireEvent.pointerUp(block, { clientX: 220, clientY: 132, pointerId: 1 });
    expect([...lane("Bolt").querySelectorAll(".tl-block")].map((b) => b.getAttribute("aria-label"))).toEqual([
      "Line at 0:02.0: Hold the course, Bolt.", "Line at 0:04.0: The engines won't take it!",
    ]);
  });

  it("dragging snaps to other lines' edges when Snap is on", async () => {
    await openEditor(SCRIPT);
    const block = lane("Vela").querySelector(".tl-block") as HTMLElement;
    block.getBoundingClientRect = rect(140, 80);
    // Out 3.0 s dragged 0.9 s right is 3.9 s: within 8 px (0.2 s) of Bolt's In at 4.0 s.
    fireEvent.pointerDown(block, { clientX: 219, pointerId: 1 });
    fireEvent.pointerMove(block, { buttons: 1, clientX: 255, pointerId: 1 });
    fireEvent.pointerUp(block, { clientX: 255, pointerId: 1 });
    fireEvent.click(lines()[0]);
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:04.0");
  });

  it("canvas: the track menu renames, changes colour and merges characters", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(within(tl()).getByRole("button", { name: "Actions for Bolt" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Rename", "Change colour", "Merge into"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Merge into" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Merge into" })).getByRole("menuitem", { name: "Vela" }));
    expect(chars().map((c) => c.textContent)).toEqual(["1Vela"]);
    expect(lane("Vela").querySelectorAll(".tl-block")).toHaveLength(2);
  });

  // Jakub, 17 Dec 13:02: "lines editor timeline character cell should open context menu when right clicking (on top of
  // 3 dots button)".
  it("canvas: right-clicking a character's cell opens its menu where you clicked", async () => {
    await openEditor(SCRIPT);
    const cell = lane("Bolt").querySelector(".tl-label") as HTMLElement;
    const right = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 120 });
    fireEvent(within(cell).getByText("Bolt"), right);
    expect(right.defaultPrevented).toBe(true);
    const menu = screen.getByRole("menu", { name: "Actions for Bolt" });
    expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Rename", "Change colour", "Merge into"]);
    expect([menu.style.left, menu.style.top]).toEqual(["40px", "120px"]);
  });

  it("canvas: the original sound is drawn above the tracks", async () => {
    const d = desktop();
    d.projects.rows = [ready("p", "Pilot")];
    d.projects.loud = new Uint8Array(1000).fill(128);
    render(<App platform={d.platform} />);
    fireEvent.click(within((await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await waitFor(() => expect(lane("Original").querySelector("canvas")?.getAttribute("data-wave")).toBe("1000"));
  });

  it("\"control how loud is the video\": volume and mute, remembered", async () => {
    await openEditor(SCRIPT);
    const video = screen.getByLabelText("Pilot video") as HTMLVideoElement;
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.4" } });
    expect(video.volume).toBeCloseTo(0.4);
    expect(screen.getByText("40%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(video.muted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    expect(localStorage.getItem("letsdubit.editor.volume")).toBe("0.4");
    localStorage.removeItem("letsdubit.editor.volume");
  });

  it("canvas: Loop line plays the selected line round and round", async () => {
    await openEditor(SCRIPT);
    const loop = screen.getByRole("button", { name: "Loop line" });
    fireEvent.click(loop);
    expect(loop.getAttribute("aria-pressed")).toBe("true");
  });

  it("splitters keep their own class: no other stylesheet rule uses theirs (a clash left an empty gap in the editor)", () => {
    const dir = resolve(__dirname, "../../client/ui/src");
    const sheets = readFileSync(resolve(dir, "components/app.css"), "utf8");
    const cls = readFileSync(resolve(dir, "features/editor/Splitter.tsx"), "utf8").match(/className=\{`([\w-]+)/)![1];
    const rules = sheets.match(new RegExp(`(^|[},\\s])\\.${cls}(?![\\w-])[^{]*\\{[^}]*\\}`, "gm")) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.join(" ")).not.toMatch(/display:\s*grid|flex:\s*1/);
  });

  it("\"No preview on the dubbed video\": each ready project row shows a picture from its video", async () => {
    const d = desktop();
    d.projects.rows = [ready("p", "Pilot"), { ...ready("q", "Copying"), state: "copying", percent: 5 }];
    render(<App platform={d.platform} />);
    const row = (n: string) => screen.getByText(n, { selector: "[data-name]" }).closest(".tr") as HTMLElement;
    await waitFor(() => expect(row("Pilot").querySelector("img.thumb")?.getAttribute("src")).toBe("asset://localhost/p/picture.jpg"));
    expect(row("Copying").querySelector("img")).toBeNull();
  });
});

describe("Line editor feedback, round 3 (Jakub, 14 Dec)", () => {
  it("\"No characters yet\", \"No lines yet\" and \"Pick a line…\" look like \"No projects yet\"", async () => {
    await openEditor();
    for (const title of ["No characters yet", "No lines yet", "No line picked"]) {
      const box = screen.getByText(title).closest(".empty") as HTMLElement;
      expect(box, title).toBeTruthy();
      expect(screen.getByText(title).tagName).toBe("STRONG");
      expect(box.getAttribute("style"), title).toBeNull();
    }
    expect(screen.getByText("Pick a line in the list or on the timeline, or press Add under Lines.").closest(".empty")).toBeTruthy();
  });

  it("\"disable right click on the video\": the video has no context menu", async () => {
    await openEditor(SCRIPT);
    const v = screen.getByLabelText("Pilot video");
    expect(fireEvent.contextMenu(v)).toBe(false);
  });
});


describe("Line editor feedback, round 4 (Jakub, 14 Dec)", () => {
  const subs = () => [...document.querySelectorAll(".stage-sub")].map((s) => [s.textContent, s.hasAttribute("data-picked")]);

  it("\"the preview video should show the subtitle that would normally show up\", and the picked one stands out", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    seekTo(5000);
    expect(subs()).toEqual([["The engines won't take it!", false]]);
    seekTo(7000);
    expect(subs()).toEqual([]);
    seekTo(2000);
    expect(subs()).toEqual([["Hold the course, Bolt.", true]]);
  });

  it("the picked subtitle has its own colour (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.stage-sub\[data-picked\]\{[^}]*color:/);
  });

  it("\"color each person subtitle their corresponding color on the preview video (or add like a strip on both ends\" (Jakub, 31 Dec)", async () => {
    const both = { ...SCRIPT, lines: [...SCRIPT.lines, { id: "4", character: "v", startMs: 5000, endMs: 6000, text: "It will." }] };
    await openEditor(both);
    const colours = () => [...document.querySelectorAll<HTMLElement>(".stage-sub")].map((s) => [s.textContent, s.style.getPropertyValue("--who")]);
    seekTo(5500);
    expect(colours()).toEqual([["The engines won't take it!", PALETTE[1]], ["It will.", PALETTE[0]]]);
    // A new colour shows at once, with the video where it was.
    fireEvent.change(screen.getByLabelText("Colour of Vela"), { target: { value: "#123456" } });
    expect(colours()[1]).toEqual(["It will.", "#123456"]);
    seekTo(8500);
    expect(colours()).toEqual([["Ha!", "var(--grey)"]]);
  });

  it("the subtitle has its character's colour on both ends (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.editor \.stage-sub\{[^}]*box-shadow:inset \d+px 0 var\(--who\),inset -\d+px 0 var\(--who\)/);
  });

  it("\"The subtitles while recording dont need the color\": outside the editor they are plain (Jakub, 31 Dec, stylesheet rule)", async () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const rules = [...css.matchAll(/([^{}]*\.stage-sub\b[^{}]*)\{([^}]*)\}/g)].filter((r) => r[2].includes("--who"));
    expect(rules.map((r) => r[1].replace(/\/\*[^]*?\*\//g, "").trim())).toEqual([".editor .stage-sub"]);
    await openEditor(SCRIPT);
    seekTo(2000);
    expect(document.querySelector(".editor .stage-sub")).toBeTruthy();
  });

  it("\"adjustment buttons when editing line time (like +0.5s -0.5s)\"", async () => {
    const d = await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Start +0.5 s" }));
    expect((screen.getByLabelText("Start") as HTMLInputElement).value).toBe("0:01.5");
    fireEvent.click(screen.getByRole("button", { name: "End −0.5 s" }));
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:02.5");
    fireEvent.click(screen.getByRole("button", { name: "End +0.5 s" }));
    fireEvent.click(screen.getByRole("button", { name: "End +0.5 s" }));
    expect((screen.getByLabelText("End") as HTMLInputElement).value).toBe("0:03.5");
    void d;
  });
});

describe("Line editor feedback, round 5 (Jakub, 15 Dec)", () => {
  const form = () => screen.getByRole("region", { name: "Selected line" });
  const val = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

  it("\"put -0.5s button on the left and +0.5 button on the right side of the input\"", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    for (const label of ["Start", "End"]) {
      const row = (screen.getByLabelText(label) as HTMLElement).parentElement!;
      const order = [...row.children].map((e) => e.getAttribute("aria-label") ?? e.tagName);
      expect(order.filter((e) => e !== "SPAN").slice(0, 3)).toEqual([`${label} −0.5 s`, "INPUT", `${label} +0.5 s`]);
    }
  });

  it("\"remove Duration\" and \"remove the Play line and two buttons … Also remove the Line 12 of 14 label\"", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[1]);
    const f = form();
    expect(f.textContent).not.toMatch(/Duration|Line 2|of 3/);
    expect(within(f).queryByRole("button", { name: /Play line|Previous line|Next line/ })).toBeNull();
    expect(within(f).queryByRole("heading")).toBeNull();
  });

  it("\"Stretch the character input to full line\" and \"add colors to easily tell the characters apart\"", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    // DUB-29 (Jakub, 17 Dec 03:42): the name in plain text, its colour in a square beside it.
    const pick = within(form()).getByRole("combobox", { name: "Character" });
    expect(pick.closest("[style*='max-width']")).toBeNull();
    expect(pick.style.color).toBe("");
    expect((pick.querySelector(".menu-swatch") as HTMLElement).style.background).toBe("rgb(146, 112, 237)");
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(pick.className).toContain("fld");
    expect(css).toMatch(/\n\.fld\{[^}]*width:100%/);
  });

  it("\"ctrl-z should work to undo\": each change undoes in turn, a burst of typing is one step, Ctrl+Y redoes", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    const text = within(form()).getByLabelText("Text");
    fireEvent.change(text, { target: { value: "Hold" } });
    fireEvent.change(text, { target: { value: "Hold it" } });
    fireEvent.click(screen.getByRole("button", { name: "Start +0.5 s" }));
    expect(val("Start")).toBe("0:01.5");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(val("Start")).toBe("0:01.0");
    expect((within(form()).getByLabelText("Text") as HTMLTextAreaElement).value).toBe("Hold it");
    fireEvent.keyDown(within(form()).getByLabelText("Text"), { key: "z", ctrlKey: true });
    expect((within(form()).getByLabelText("Text") as HTMLTextAreaElement).value).toBe("Hold the course, Bolt.");
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect((within(form()).getByLabelText("Text") as HTMLTextAreaElement).value).toBe("Hold it");
    fireEvent.keyDown(document.body, { key: "Z", ctrlKey: true, shiftKey: true });
    expect(val("Start")).toBe("0:01.5");
  });

  it("\"the dragging once started should end once the LMB is up\", wherever the pointer is; a drag undoes in one step", async () => {
    await openEditor(SCRIPT);
    const tl = screen.getByRole("region", { name: "Timeline" });
    fireEvent.click(within(tl).getByLabelText("Snap"));
    const block = () => tl.querySelector('[data-lane="Vela"] .tl-block') as HTMLElement;
    block().getBoundingClientRect = () => ({ left: 140, right: 220, top: 0, bottom: 24, width: 80, height: 24, x: 140, y: 0, toJSON() {} });
    fireEvent.pointerDown(block(), { clientX: 180, clientY: 100, pointerId: 1 });
    // Moved over other things, not the block: it still follows.
    fireEvent.pointerMove(document.body, { clientX: 200, clientY: 100, buttons: 1, pointerId: 1 });
    fireEvent.pointerMove(document.body, { clientX: 220, clientY: 100, buttons: 1, pointerId: 1 });
    fireEvent.pointerUp(document.body, { clientX: 220, clientY: 100, pointerId: 1 });
    fireEvent.click(lines()[0]);
    expect(val("Start")).toBe("0:02.0");
    // After the button is up, moving does nothing.
    fireEvent.pointerMove(document.body, { clientX: 400, clientY: 100, buttons: 0, pointerId: 1 });
    expect(val("Start")).toBe("0:02.0");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(val("Start")).toBe("0:01.0");
  });

  it("\"Loop selected line button … doesnt work\": with Loop on, playing keeps going round the picked line", async () => {
    await openEditor(SCRIPT);
    const v = screen.getByLabelText("Pilot video") as HTMLVideoElement;
    fireEvent.click(lines()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Loop line" }));
    let frame: FrameRequestCallback | null = null;
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => { frame = cb; return 1; };
    try {
      act(() => { v.dispatchEvent(new Event("play")); });
      const tick = (s: number) => act(() => { v.currentTime = s; const f = frame!; frame = null; f(0); });
      tick(2.5);
      expect(v.currentTime).toBe(2.5);
      tick(3.1); // past Out (3.0): back to In
      expect(v.currentTime).toBe(1);
      tick(7); // the playhead put somewhere else: back to the line
      expect(v.currentTime).toBe(1);
    } finally { window.requestAnimationFrame = raf; }
  });

  it("\"the arrow keys (up down) should switch between lines\"", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(lines()[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(lines()[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.body, { key: "ArrowUp" });
    expect(lines()[1].getAttribute("aria-selected")).toBe("true");
    // In a time box ↑ ↓ still nudge the time.
    fireEvent.keyDown(screen.getByLabelText("Start"), { key: "ArrowUp" });
    expect(lines()[1].getAttribute("aria-selected")).toBe("true");
    expect(val("Start")).toBe("0:04.1");
  });
});

describe("Feedback, 15 Dec afternoon (Jakub)", () => {
  it("\"no Undo (ctrl+z) notification\": undo and redo say so in the status bar, and it goes away by itself", async () => {
    await openEditor({ ...SCRIPT, lines: SCRIPT.lines.map((l) => ({ ...l, character: l.character ?? SCRIPT.characters[0].id })) });
    const bar = () => document.querySelector(".footer-status")!;
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(bar().textContent).toBe("There is nothing to undo.");
    fireEvent.click(lines()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Start +0.5 s" }));
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(bar().textContent).toBe("Undone. Press Ctrl+Y to redo.");
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(bar().textContent).toBe("Not savedRedone.");
    await waitFor(() => expect(bar().textContent).toBe("Not saved"), { timeout: 5000 });
  }, 10000);

  it("\"table has checkboxes for multiple selection [delete merge]\": tick lines (box, Ctrl+click or Shift+click), then Merge or Remove them together", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(within(lines()[0]).getByLabelText("Tick line 1"));
    fireEvent.click(lines()[2], { ctrlKey: true });
    expect(screen.getByRole("button", { name: "Merge 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge 2" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[0].textContent).toContain("Hold the course, Bolt. Ha!");
    // Undo brings them back; Shift+click ticks a run, and Remove takes them all.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(lines()).toHaveLength(3);
    fireEvent.click(lines()[0]);
    fireEvent.click(lines()[2], { shiftKey: true });
    expect(lines().filter((o) => o.hasAttribute("data-ticked"))).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Remove 3 lines" }));
    // "if you remove more than 1 line at a time, show a confirmation dialog" (Jakub, 17 Dec 12:43).
    const ask = screen.getByRole("alertdialog", { name: "Remove 3 lines?" });
    // "Do not show what lines will be removed. Just say that you are about to remove X lines." (Jakub, 17 Dec 12:49)
    expect(within(ask).queryByRole("list")).toBeNull();
    expect(ask.querySelector("[data-hit]")).toBeNull();
    expect(ask.querySelector(".dialog-p")!.textContent).toBe("You're about to remove 3 lines.");
    expect(ask.classList.contains("dialog-wide")).toBe(false);
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Remove 3 lines" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove lines" }));
    expect(lines()).toHaveLength(0);
  });

  it("removing one line asks nothing (Jakub, 17 Dec 12:43: only more than one)", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(lines()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Remove line" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(lines()).toHaveLength(2);
  });

  it("Merge voices from the characters table: a Merge button and a right-click menu", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(chars()[1]);
    fireEvent.click(screen.getByRole("button", { name: "Merge character" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Merge Bolt into" })).getByRole("menuitem", { name: "Merge into Vela" }));
    expect(chars().map((c) => c.textContent)).toEqual([expect.stringContaining("Vela")]);
    expect(lines()[1].textContent).toContain("Vela");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    fireEvent.contextMenu(chars()[0]);
    const menu = screen.getByRole("menu", { name: "Actions for Vela" });
    expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Rename", "Change colour", "Merge into", "Remove"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Merge into" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Merge into" })).getByRole("menuitem", { name: "Bolt" }));
    expect(chars()).toHaveLength(1);
    expect(lines()[0].textContent).toContain("Bolt");
  });
});

describe("Feedback, 15 Dec evening", () => {
  const box = (n: number) => within(lines()[n - 1]).getByRole("checkbox");
  it("\"merging multiple lines should merge to the one i picked first\"", async () => {
    const d = await openEditor(structuredClone(SCRIPT));
    fireEvent.click(box(3));
    fireEvent.click(box(1));
    fireEvent.click(screen.getByRole("button", { name: "Merge 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    const merged = d.projects.saved[0].lines.find((l) => l.startMs === 1000)!;
    expect([merged.id, merged.endMs, merged.text]).toEqual(["3", 9000, "Hold the course, Bolt. Ha!"]);
  });

  it("\"… /currently selected one\": Ctrl+click from the selected line merges into it, and it keeps its character", async () => {
    const d = await openEditor(structuredClone(SCRIPT));
    fireEvent.click(lines()[1]);
    fireEvent.click(lines()[0], { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Merge 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    const merged = d.projects.saved[0].lines[0];
    expect([merged.id, merged.character]).toEqual(["2", "b"]);
  });

  it("\"when selecting multiple lines, only the options that are available should be enabled\"", async () => {
    await openEditor(structuredClone(SCRIPT));
    fireEvent.click(lines()[0]);
    fireEvent.click(box(1));
    fireEvent.click(box(2));
    const on = (name: string | RegExp) => !(screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
    expect([on("Add line"), on("Merge 2"), on("Remove 2 lines")]).toEqual([false, true, true]);
  });

  it("\"i wanna be able to merge voices the same way i merge lines\": tick characters, Merge N, into the one picked first", async () => {
    const d = await openEditor(structuredClone(SCRIPT));
    fireEvent.click(within(chars()[1]).getByRole("checkbox", { name: "Tick Bolt" }));
    fireEvent.click(chars()[0], { ctrlKey: true });
    expect((screen.getByRole("button", { name: "Add character" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Merge selected (2)" }));
    expect(chars().map((c) => c.textContent)).toEqual([expect.stringContaining("Bolt")]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].lines.map((l) => l.character)).toEqual(["b", "b", null]);
  });

  it("\"when drag and dropping on timeline, the scroll is not moving element that is being dragged\": the block follows the scroll", async () => {
    const d = await openEditor(structuredClone(SCRIPT));
    const block = screen.getByRole("button", { name: "Line at 0:01.0: Hold the course, Bolt." });
    block.getBoundingClientRect = () => ({ left: 40, right: 120, top: 0, bottom: 24, width: 80, height: 24, x: 40, y: 0, toJSON() {} });
    fireEvent(block, new MouseEvent("pointerdown", { bubbles: true, clientX: 80, clientY: 10, button: 0, buttons: 1 }));
    act(() => { dispatchEvent(new MouseEvent("pointermove", { clientX: 130, clientY: 10, buttons: 1 })); });
    // The wheel scrolls the timeline 400 px on while the button is held, the pointer staying put.
    const sc = screen.getByLabelText("Timeline tracks");
    Object.defineProperty(sc, "scrollLeft", { value: 400, configurable: true });
    fireEvent.scroll(sc);
    act(() => { dispatchEvent(new MouseEvent("pointerup", { clientX: 130, clientY: 10 })); });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    // 50 px moved plus 400 px scrolled, at 40 px a second.
    expect(d.projects.saved[0].lines.find((l) => l.id === "1")!.startMs).toBe(12_250);
  });
});

describe("Feedback, 16 Dec", () => {
  const original = () => {
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 800, top: 0, bottom: 28, width: 800, height: 28, x: 0, y: 0, toJSON() {} });
    return o;
  };
  const ev = (type: string, s: number) => fireEvent(original(), new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
  const cuts = () => document.querySelectorAll("[data-cut]:not(.ed-row)").length;
  const key = (k: string, shift = false) => fireEvent.keyDown(document.body, { key: k, ctrlKey: true, shiftKey: shift });

  it("\"ctrl+z doesnt work on cutting video\": Ctrl+Z takes a marked cut back off, Ctrl+Y puts it back, bringing one back undoes too", async () => {
    await openEditor(structuredClone(SCRIPT));
    ev("pointerdown", 2); ev("pointermove", 5); ev("pointerup", 5);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(cuts()).toBe(1);
    expect(lines()[1].getAttribute("data-cut")).toBe("short");
    key("z");
    expect(cuts()).toBe(0);
    expect(lines()[1].getAttribute("data-cut")).toBeNull();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    key("y");
    expect(cuts()).toBe(1);
    // Bring it back (click it, Delete), then Ctrl+Z marks it again.
    ev("pointerdown", 3); ev("pointerup", 3);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(cuts()).toBe(0);
    key("z");
    expect(cuts()).toBe(1);
  });

  it("\"the video pane needs larger min width because some of the video controls disappear\": 480 px at least, and the volume slider gives way", async () => {
    await openEditor();
    expect((document.querySelector(".editor-body") as HTMLElement).style.gridTemplateColumns).toMatch(/minmax\(480px, 1fr\)$/);
    const vol = screen.getByRole("slider", { name: "Volume" }) as HTMLElement;
    expect([vol.style.flex, vol.style.minWidth]).toEqual(["0 1 88px", "40px"]);
  });

  it("\"rename cannot have the same icon as edit\"", async () => {
    await openEditor(structuredClone(SCRIPT));
    fireEvent.contextMenu(chars()[0]);
    const rename = screen.getByRole("menuitem", { name: "Rename" });
    expect(rename.querySelector("svg")!.getAttribute("data-icon")).toBe("rename");
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
    expect(within(row).getByRole("button", { name: "Edit Pilot" }).querySelector("svg")!.getAttribute("data-icon")).toBe("edit");
    fireEvent.contextMenu(row);
    expect(screen.getByRole("menuitem", { name: "Rename" }).querySelector("svg")!.getAttribute("data-icon")).toBe("rename");
    expect(screen.getByRole("menuitem", { name: "Edit" }).querySelector("svg")!.getAttribute("data-icon")).toBe("edit");
  });
});

describe("Feedback, 16 Dec night", () => {
  const pick = (a: number, b: number) => {
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 800, top: 0, bottom: 28, width: 800, height: 28, x: 0, y: 0, toJSON() {} });
    const ev = (type: string, s: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", a); ev("pointermove", b); ev("pointerup", b);
  };
  const track = (name: string) => {
    const t = document.querySelector(`[data-lane="${name}"] [data-track]`) as HTMLElement;
    t.getBoundingClientRect = () => ({ left: 0, right: 800, top: 0, bottom: 24, width: 800, height: 24, x: 0, y: 0, toJSON() {} });
    return t;
  };

  it("\"the context menu for cutting should work on every line in that selection, not just the track\": a character's track and a line in it", async () => {
    await openEditor(structuredClone(SCRIPT));
    pick(2, 7);
    fireEvent.contextMenu(track("Unassigned"), { clientX: 3 * 40 });
    expect(screen.getByRole("menuitem", { name: "Delete 0:02.0 to 0:07.0" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    // Right-click the block of a line inside it (Bolt's, 4 to 6.5 s), then cut from there.
    track("Bolt");
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Line at 0:04.0/ }), { clientX: 5 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete 0:02.0 to 0:07.0" }));
    expect(document.querySelectorAll(".tl-cut")).toHaveLength(1);
    // Outside the picked part there's no Cut out.
    fireEvent.contextMenu(track("Unassigned"), { clientX: 15 * 40 });
    expect(screen.queryByRole("menuitem", { name: /^Delete/ })).toBeNull();
  });

  it("\"Remove cut clip button from video preview\"", async () => {
    await openEditor(structuredClone(SCRIPT));
    expect(screen.queryByRole("button", { name: "Clip" })).toBeNull();
  });
});

describe("Merge into submenu (Jakub, 16 Dec)", () => {
  const SIX: Script = {
    characters: [{ id: "a", name: "Bolt", colour: "#3B82F6" }, { id: "b", name: "Vela", colour: "#8B5CF6" }, { id: "c", name: "Nyx", colour: "#22C55E" }],
    lines: [{ id: "l1", startMs: 1000, endMs: 2000, character: "a", text: "Hi" }],
  };

  it("\"do one option Merge into and then it opens submenu with option to chose what to merge into\"", async () => {
    await openEditor(SIX);
    fireEvent.contextMenu(chars()[0]);
    const menu = screen.getByRole("menu", { name: "Actions for Bolt" });
    const item = within(menu).getByRole("menuitem", { name: "Merge into" });
    expect(within(menu).queryByRole("menuitem", { name: /Merge into \w/ })).toBeNull();
    expect(item.getAttribute("aria-haspopup")).toBe("menu");
    expect(screen.queryByRole("menu", { name: "Merge into" })).toBeNull();
    // The keyboard opens it with the right arrow and closes it with the left.
    item.focus();
    fireEvent.keyDown(item, { key: "ArrowRight" });
    const sub = screen.getByRole("menu", { name: "Merge into" });
    expect(within(sub).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Vela", "Nyx"]);
    expect(document.activeElement?.textContent).toBe("Vela");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Nyx");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(screen.queryByRole("menu", { name: "Merge into" })).toBeNull();
    expect(document.activeElement).toBe(item);
    // Hovering opens it too; picking one merges.
    fireEvent.pointerEnter(item.parentElement!);
    fireEvent.click(within(screen.getByRole("menu", { name: "Merge into" })).getByRole("menuitem", { name: "Nyx" }));
    expect(chars().map((c) => c.textContent)).toEqual([expect.stringContaining("Vela"), expect.stringContaining("Nyx")]);
  });

  it("the submenu sits beside its item (stylesheet)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.submenu\{position:absolute;left:calc\(100% \+ 2px\)/);
    // Near the right edge it opens to the left.
    expect(css).toMatch(/\.submenu\[data-left\]\{left:auto;right:calc\(100% \+ 2px\)\}/);
  });
});

describe("Right-click anywhere on the tracks (Jakub, 16 Dec)", () => {
  const tl = () => screen.getByRole("region", { name: "Timeline" });
  it("\"when area for cutting is selected, and i right click on the lines between the actual Person lines\" the cut menu shows", async () => {
    await openEditor(SCRIPT);
    const original = tl().querySelector("[data-original]") as HTMLElement;
    for (const el of tl().querySelectorAll("[data-original], [data-track]")) (el as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 2000, bottom: 24, width: 2000, height: 24, x: 0, y: 0, toJSON() {} });
    fireEvent(original, new MouseEvent("pointerdown", { bubbles: true, clientX: 80, button: 0, buttons: 1 }));
    fireEvent(original, new MouseEvent("pointermove", { bubbles: true, clientX: 240, buttons: 1 }));
    fireEvent(original, new MouseEvent("pointerup", { bubbles: true, clientX: 240 }));
    // The space around Bolt's track, inside his lane but outside the track itself.
    const lane = tl().querySelector('[data-lane="Bolt"]') as HTMLElement;
    const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 160 });
    fireEvent(lane, ev);
    expect(ev.defaultPrevented).toBe(true);
    const items = within(screen.getByRole("menu", { name: "Timeline actions" })).getAllByRole("menuitem").map((m) => m.textContent);
    expect(items[0]).toBe("Delete 0:02.0 to 0:06.0");
    // Only what the part can do since DUB-88.
    expect(items).not.toContain("Add line here for Bolt");
  });

  it("\"There should be no other context menus then the ones we define\"", async () => {
    await openEditor(SCRIPT);
    for (const el of [document.body, screen.getByRole("listbox", { name: "Lines" }), screen.getByRole("button", { name: "Save" })]) {
      const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
    }
  });
});

import { placeBeside } from "../../client/ui/src/components/onScreen";
import { choose, optionsOf } from "./fakes/select";

describe("The Merge into submenu stays on screen (Jakub, 16 Dec)", () => {
  const box = (r: { left: number; top: number; width: number; height: number }, flipped?: { left: number }) => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => {
      const left = "left" in el.dataset && flipped ? flipped.left : r.left;
      return { left, top: r.top, right: left + r.width, bottom: r.top + r.height, width: r.width, height: r.height, x: left, y: r.top, toJSON() {} };
    };
    return el;
  };

  it("\"when using the merge into submenu, it sometimes goes off the screen\": near the bottom it moves up", () => {
    // jsdom's window is 1024 × 768.
    const el = box({ left: 300, top: 700, width: 200, height: 200 });
    placeBeside(el);
    expect(el.style.top).toBe(`${-5 + (768 - 4 - 200) - 700}px`);
    expect("left" in el.dataset).toBe(false);
  });

  it("near the right edge it opens to the left; taller than the window, it scrolls from the top", () => {
    const el = box({ left: 900, top: 100, width: 200, height: 900 }, { left: 600 });
    placeBeside(el);
    expect("left" in el.dataset).toBe(true);
    expect(el.style.maxHeight).toBe(`${768 - 8}px`);
    expect(el.style.overflowY).toBe("auto");
    expect(el.style.top).toBe(`${-5 + 4 - 100}px`);
  });

  it("a submenu that fits is left where it is", () => {
    const el = box({ left: 300, top: 100, width: 200, height: 120 });
    placeBeside(el);
    expect(el.style.top).toBe("");
    expect("left" in el.dataset).toBe(false);
  });
});

// Jakub, 17 Dec 12:50: "I want to be able to click anywhere in the checkbox column so it's easier to hit, not just the
// checkbox (very small hitbox)".
describe("The tick column is easy to hit (DUB-29)", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

  it("a click anywhere in a line's tick cell ticks it, and doesn't pick the line", async () => {
    await openEditor(SCRIPT);
    const cell = within(lines()[1]).getByLabelText("Tick line 2").closest(".tick-cell") as HTMLElement;
    expect(cell.tagName).toBe("LABEL");
    fireEvent.click(cell);
    expect(lines()[1].hasAttribute("data-ticked")).toBe(true);
    expect(lines()[1].getAttribute("aria-selected")).toBe("false");
    fireEvent.click(cell);
    expect(lines()[1].hasAttribute("data-ticked")).toBe(false);
  });

  it("so do the characters' and both Tick all cells", async () => {
    await openEditor(SCRIPT);
    for (const name of ["Tick Vela", "Tick all characters", "Tick all lines"]) {
      expect(screen.getByLabelText(name).closest(".tick-cell")?.tagName, name).toBe("LABEL");
    }
  });

  it("the cell fills the row's height and its left padding", () => {
    expect(css).toMatch(/\.tick-cell\{[^}]*align-self:stretch[^}]*margin-left:-16px[^}]*padding-left:16px/);
  });
});

// Jakub, 17 Dec 13:18: "When i change line in the lines editor lines table it unchecks everything (should not be a case)".
describe("Picking a row keeps the ticks (DUB-29)", () => {
  it("clicking another line keeps the ticked lines ticked", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 2"));
    fireEvent.click(lines()[2]);
    expect(lines()[2].getAttribute("aria-selected")).toBe("true");
    expect(lines().map((l) => l.hasAttribute("data-ticked"))).toEqual([true, true, false]);
  });

  it("clicking another character keeps the ticked characters ticked", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(screen.getByLabelText("Tick Vela"));
    fireEvent.click(chars()[1]);
    expect(chars()[1].getAttribute("aria-selected")).toBe("true");
    expect(chars().map((c) => c.hasAttribute("data-ticked"))).toEqual([true, false]);
  });
});

// Jakub, 17 Dec 23:02 (project chat): "lines list missing right click > delete (context menu)".
describe("Removing from a line's right-click menu (DUB-31, named Remove by DUB-32)", () => {
  it("Remove line removes the line right-clicked", async () => {
    await openEditor(SCRIPT);
    fireEvent.contextMenu(lines()[1]);
    const del = screen.getByRole("menuitem", { name: "Remove line" });
    expect(del.className).toContain("danger");
    fireEvent.click(del);
    expect(lines()).toHaveLength(2);
    expect(lines().map((l) => l.textContent).join()).not.toContain("The engines won't take it!");
  });

  it("with lines ticked, Remove selected asks, then removes them all", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 2"));
    fireEvent.contextMenu(lines()[1]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove selected" }));
    const ask = await screen.findByRole("alertdialog", { name: "Remove 2 lines?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Remove lines" }));
    expect(lines()).toHaveLength(1);
  });
});

// Jakub, 17 Dec 14:57: "when selecting multiple lines in lines editor on the list you should be able to merge them
// with right click (Merge selected) or do Merge with next line too".
describe("Merging from a line's right-click menu (DUB-29)", () => {
  const items = () => within(screen.getByRole("menu", { name: "Line actions" })).getAllByRole("menuitem").map((m) => m.textContent);

  it("with lines ticked: Merge selected merges the ticked lines", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 2"));
    fireEvent.contextMenu(lines()[1]);
    // "merge with next line should appear only if you have one line selected" (Jakub, 17 Dec 15:04)
    expect(items()).toEqual(["Move to", "Merge selected", "Remove selected"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Merge selected" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[0].textContent).toContain("Hold the course, Bolt. The engines won't take it!");
  });

  it("with one line ticked, Merge with next line merges the line right-clicked", async () => {
    await openEditor(SCRIPT);
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.contextMenu(lines()[1]);
    expect(items()).toEqual(["Move to", "Merge with next line", "Remove line"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Merge with next line" }));
    expect(lines()).toHaveLength(2);
    expect(lines()[1].textContent).toContain("The engines won't take it! Ha!");
  });

  it("with nothing ticked there is no Merge selected, and the last line can't merge with a next one", async () => {
    await openEditor(SCRIPT);
    fireEvent.contextMenu(lines()[2]);
    expect(items()).toEqual(["Move to", "Merge with next line", "Remove line"]);
    expect((screen.getByRole("menuitem", { name: "Merge with next line" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the timeline's menu: Merge with next line with one line ticked, Merge selected with more", async () => {
    await openEditor(SCRIPT);
    const block = () => screen.getByRole("region", { name: "Timeline" }).querySelectorAll(".tl-block")[1] as HTMLElement;
    const names = () => within(screen.getByRole("menu", { name: "Line actions" })).getAllByRole("menuitem").map((m) => m.textContent);
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 3"));
    fireEvent.contextMenu(block());
    expect(names()).toContain("Merge selected");
    expect(names()).not.toContain("Merge with next line");
    fireEvent.keyDown(screen.getByRole("menu", { name: "Line actions" }), { key: "Escape" });
    fireEvent.click(screen.getByLabelText("Tick line 3"));
    fireEvent.contextMenu(block());
    expect(names()).not.toContain("Merge selected");
    // Bolt has no line after it (DUB-165: the timeline merges with the character's next line, last-small-slips.test.tsx).
    expect((screen.getByRole("menuitem", { name: "Merge with next line" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
