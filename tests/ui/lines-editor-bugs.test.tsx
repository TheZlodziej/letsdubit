// DUB-214: the line editor's bugs B9 to B48 of 1 January 2027. docs/tasks/lines-editor-bugs/design.md.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { choose } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }, { id: "q", name: "Quill", colour: "#E6579F" }],
  lines: [
    { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "One blade." },
    { id: "2", character: "b", startMs: 4_000, endMs: 6_000, text: "Two." },
    { id: "3", character: "v", startMs: 8_000, endMs: 9_000, text: "Three blade." },
    { id: "4", character: "b", startMs: 12_000, endMs: 14_000, text: "Four." },
    { id: "5", character: "v", startMs: 40_000, endMs: 42_000, text: "Five." },
  ],
};

async function editor(script: Script = SCRIPT) {
  const d = desktop();
  d.projects.rows = [{ ...PILOT }];
  d.projects.scripts.p = structuredClone(script);
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(document.querySelector(".tl-block")).toBeTruthy());
  return d;
}
const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const row = (id: string) => document.querySelector(`.ed-lines [data-line="${id}"]`) as HTMLElement;
const rows = () => [...document.querySelectorAll(".ed-lines [data-line]")].map((r) => (r as HTMLElement).dataset.line);
const said = () => [...document.querySelectorAll(".ed-lines [data-line] .who")].map((r) => r.textContent);
const picked = () => document.querySelector<HTMLElement>(".ed-lines [aria-selected=true]")?.dataset.line;
const ticked = () => [...document.querySelectorAll<HTMLElement>(".ed-lines [data-ticked]")].map((r) => r.dataset.line);
const tick = (...n: number[]) => n.forEach((i) => fireEvent.click(screen.getByLabelText(`Tick line ${i}`)));
const key = (k: string, el: Element = document.activeElement ?? document.body, more = {}) => fireEvent.keyDown(el, { key: k, ...more });
const ctrl = (k: string, el?: Element) => key(k, el, { ctrlKey: true });
const find = (q: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Search lines" }), { target: { value: q } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const menu = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
const field = (name: "Start" | "End") => screen.getByLabelText(name) as HTMLInputElement;
const text = () => document.getElementById("ln-text") as HTMLTextAreaElement;
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => { act(() => el.focus()); fireEvent.change(el, { target: { value } }); };
const time = () => document.querySelector("[data-time]")!.textContent;
const questions = () => screen.queryAllByRole("alertdialog");
const tracks = () => screen.getByLabelText("Timeline tracks");

// The timeline: 40 px a second, tracks 34 px high. jsdom has no layout and no PointerEvent, so both are given here.
const PX = 40;
const block = (id: string) => screen.getByRole("button", { name: new RegExp(`^Line at .*: ${SCRIPT.lines.find((l) => l.id === id)!.text}`) });
const lane = (name: string) => document.querySelector(`.timeline [data-lane="${name}"]`) as HTMLElement;
const track = (name: string) => lane(name).querySelector("[data-track]") as HTMLElement;
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} });
function laidOut() {
  document.querySelectorAll<HTMLElement>(".timeline [data-lane-at]").forEach((el, i) => { el.getBoundingClientRect = () => rect(0, 100 + i * 34, 2400, 34); });
  document.querySelectorAll<HTMLElement>(".timeline [data-track], .timeline [data-original]").forEach((el) => { el.getBoundingClientRect = () => rect(0, 100, 2400, 26); });
  document.querySelectorAll<HTMLElement>(".tl-block").forEach((el) => { el.getBoundingClientRect = () => rect(parseFloat(el.style.left), 100, parseFloat(el.style.width), 26); });
}
const at = (type: string, x: number, y: number, el: Element | Window, buttons = 1) => fireEvent(el as Element, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons }));
/** Takes a line by its middle and moves it by this much; it's let go unless `hold`. */
function drag(id: string, dx: number, dy = 0, hold = false) {
  laidOut();
  const l = SCRIPT.lines.find((x) => x.id === id)!, x = ((l.startMs + l.endMs) / 2000) * PX, y = 117 + SCRIPT.characters.findIndex((c) => c.id === l.character) * 34;
  at("pointerdown", x, y, block(id));
  at("pointermove", x + dx, y + dy, window);
  if (!hold) at("pointerup", x + dx, y + dy, window, 0);
}
async function saved(d: Awaited<ReturnType<typeof editor>>) {
  press("Save");
  await waitFor(() => expect(d.projects.saved.length).toBeGreaterThan(0));
  return Object.fromEntries(d.projects.saved.at(-1)!.lines.map((l) => [l.id, l]));
}

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe("what a change is about", () => {
  it("B9: Character changes the line shown, not other ticked ones", async () => {
    await editor();
    tick(1, 2);
    fireEvent.click(row("4"));
    await choose(() => screen.getByRole("combobox", { name: "Character" }), "q");
    expect(said()).toEqual(["Vela", "Bolt", "Vela", "Quill", "Vela"]);
  });

  it("B10: Delete never removes a line the search hides", async () => {
    await editor();
    find("blade");
    fireEvent.click(row("3"));
    key("Delete", document.body);
    expect(picked()).toBe("1");
    key("Delete", document.body);
    key("Delete", document.body);
    find("");
    expect(rows()).toEqual(["2", "4", "5"]);
  });

  it("B10: nor one that was picked before the search hid it", async () => {
    await editor();
    fireEvent.click(row("2"));
    find("blade");
    expect(button("Remove line").disabled).toBe(true);
    key("Delete", document.body);
    ctrl("x", document.body);
    find("");
    expect(rows()).toHaveLength(5);
  });

  it("B12: Delete after a character's name is about the character", async () => {
    await editor();
    fireEvent.click(row("2"));
    press("Rename Quill");
    key("Enter", screen.getByLabelText("Character name"));
    key("Delete", document.body);
    expect(rows()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Rename Quill" })).toBeNull();
  });

  it("B12: also after Add character, and after the character's menu", async () => {
    await editor();
    fireEvent.click(row("2"));
    press("Add character");
    key("Enter", screen.getByLabelText("Character name"));
    key("Delete", document.body);
    expect(rows()).toHaveLength(5);
    expect(screen.queryByText("Character 1")).toBeNull();
    fireEvent.click(row("2"));
    fireEvent.contextMenu(button("Rename Bolt"));
    key("Escape", document.body);
    key("Delete", document.body);
    expect(screen.getByRole("alertdialog", { name: "Remove Bolt?" })).toBeTruthy();
    expect(rows()).toHaveLength(5);
  });

  it("B22: dragging a line picks it, and the playhead stays", async () => {
    await editor();
    fireEvent.click(row("2"));
    drag("5", 40);
    expect(picked()).toBe("5");
    expect(time()).toBe("0:04.0");
  });

  it("B24: Merge takes the next line the search shows, not a hidden one", async () => {
    await editor();
    find("blade");
    fireEvent.click(row("1"));
    press("Merge");
    expect(screen.queryByText("One blade. Three blade.", { selector: ".cut" })).toBeTruthy();
    find("");
    expect(rows()).toEqual(["1", "2", "4", "5"]);
    find("blade");
    expect(button("Merge").disabled).toBe(true);
  });

  it("B27: Add gives the line to the character the picked one has now", async () => {
    await editor();
    fireEvent.click(row("1"));
    await choose(() => screen.getByRole("combobox", { name: "Character" }), "q");
    press("Add line");
    expect(said().filter((n) => n === "Quill")).toHaveLength(2);
    // A character picked after it still wins.
    fireEvent.click(screen.getByText("2", { selector: ".ed-chars .c-num" }));
    press("Add line");
    expect(said().filter((n) => n === "Bolt")).toHaveLength(3);
  });

  it("B28: Remove is about the one ticked character", async () => {
    await editor();
    fireEvent.click(screen.getByText("1", { selector: ".ed-chars .c-num" }));
    fireEvent.click(screen.getByLabelText("Tick Bolt"));
    press("Remove character");
    expect(screen.getByRole("alertdialog", { name: "Remove Bolt?" })).toBeTruthy();
  });

  it("B29: the list's menu on a line that isn't ticked removes that line", async () => {
    await editor();
    tick(4, 5);
    fireEvent.contextMenu(row("2"));
    menu("Remove line");
    expect(questions()).toHaveLength(0);
    expect(rows()).toEqual(["1", "3", "4", "5"]);
    fireEvent.contextMenu(row("4"));
    menu("Remove selected");
    expect(questions()).toHaveLength(1);
  });

  it("B38: after Delete the video is at the newly picked line", async () => {
    await editor();
    fireEvent.click(row("2"));
    key("Delete", document.body);
    expect([picked(), time(), video().currentTime]).toEqual(["3", "0:08.0", 8]);
  });

  it("B38: after Ctrl+X it stays, so Ctrl+V puts the line back where it was", async () => {
    await editor();
    fireEvent.click(row("2"));
    ctrl("x", document.body);
    expect(time()).toBe("0:04.0");
  });

  it("B39: Remove and Merge work with one line ticked and none picked", async () => {
    await editor();
    tick(3);
    expect([button("Merge").disabled, button("Remove line").disabled]).toEqual([false, false]);
    press("Remove line");
    expect(rows()).toEqual(["1", "2", "4", "5"]);
  });

  it("B42: Ctrl+click and Shift+click on a character's name tick it", async () => {
    await editor();
    const chars = () => [...document.querySelectorAll(".ed-chars [data-ticked]")].length;
    fireEvent.click(button("Rename Bolt"), { ctrlKey: true });
    expect([chars(), screen.queryByLabelText("Character name")]).toEqual([1, null]);
    fireEvent.click(screen.getByText("1", { selector: ".ed-chars .c-num" }));
    fireEvent.click(button("Rename Quill"), { shiftKey: true });
    expect(chars()).toBe(3);
  });

  it("B43: Ctrl+click doesn't also tick a picked line the search hides", async () => {
    await editor();
    fireEvent.click(row("2"));
    find("blade");
    fireEvent.click(row("3"), { ctrlKey: true });
    find("");
    expect(ticked()).toEqual(["3"]);
  });
});

describe("the search", () => {
  it("B25: a line added while it's on is shown", async () => {
    await editor();
    find("blade");
    press("Add line");
    expect(rows()).toHaveLength(6);
    expect(picked()).toBeTruthy();
  });

  it("B26: Unassigned finds the lines nobody says", async () => {
    await editor({ ...SCRIPT, lines: SCRIPT.lines.map((l) => (l.id === "4" ? { ...l, character: null } : l)) });
    find("unassigned");
    expect(rows()).toEqual(["4"]);
  });
});

describe("keys", () => {
  it.each(["Tick line 1", "Snap", "Follow playhead", "Zoom"])("B11: they work after a click on %s", async (name) => {
    await editor();
    fireEvent.click(row("2"));
    const box = screen.getByLabelText(name);
    fireEvent.pointerDown(box);
    act(() => box.focus());
    key("ArrowDown", box);
    expect(picked()).toBe("3");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    key(" ", box);
    expect(play).toHaveBeenCalled();
  });

  it("B11: a box reached with Tab is still ticked with Space", async () => {
    await editor();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    key("Tab", document.body);
    const snap = screen.getByLabelText("Snap");
    act(() => snap.focus());
    expect(key(" ", snap)).toBe(true);
    expect(play).not.toHaveBeenCalled();
  });

  it("B13: they don't go through the open Character list", async () => {
    await editor();
    fireEvent.click(row("3"));
    fireEvent.click(screen.getByRole("combobox", { name: "Character" }));
    for (const k of ["Delete", "i", "o"]) key(k);
    expect(rows()).toHaveLength(5);
    expect(screen.getByText("Save").closest("button")!.disabled).toBe(true);
  });

  it("B14: Ctrl+Z while typing keeps the cursor in Text", async () => {
    await editor();
    fireEvent.click(row("3"));
    type(text(), "Three blade. abc");
    ctrl("z", text());
    expect(text().value).toBe("Three blade.");
    expect(document.activeElement).toBe(text());
  });

  it("B14: also when it goes back to another line, and in a time", async () => {
    await editor();
    fireEvent.click(row("1"));
    type(text(), "Changed.");
    fireEvent.click(row("3"));
    act(() => text().focus());
    ctrl("z", text());
    expect([picked(), text().value]).toEqual(["1", "One blade."]);
    expect(document.activeElement).toBe(text());
    type(field("End"), "0:03.5");
    ctrl("z", field("End"));
    expect(field("End").value).toBe("0:03.0");
    expect(document.activeElement).toBe(field("End"));
  });

  it("B48: a bar between panes counts from the height on screen", async () => {
    await editor();
    const bar = screen.getByRole("separator", { name: "Resize timeline" });
    (bar.nextElementSibling as HTMLElement).getBoundingClientRect = () => rect(0, 0, 900, 180) as DOMRect;
    key("ArrowDown", bar);
    expect(bar.getAttribute("aria-valuenow")).toBe("164");
  });
});

describe("typing and saving", () => {
  it("B16: Save turns on as soon as a time or a name is typed, and one click saves it", async () => {
    const d = await editor();
    fireEvent.click(row("2"));
    type(field("Start"), "0:04.5");
    expect(button("Save").disabled).toBe(false);
    expect((await saved(d))["2"].startMs).toBe(4_500);
    await waitFor(() => expect(button("Save").disabled).toBe(true));
    press("Rename Vela");
    type(screen.getByLabelText("Character name") as HTMLInputElement, "Vera");
    press("Save");
    await waitFor(() => expect(d.projects.saved.at(-1)!.characters[0].name).toBe("Vera"));
  });

  it("B16: not for what isn't a time, or is the time it was", async () => {
    await editor();
    fireEvent.click(row("2"));
    type(field("Start"), "abc");
    expect(button("Save").disabled).toBe(true);
    type(field("Start"), "0:04.5");
    type(field("Start"), "0:04.0");
    expect(button("Save").disabled).toBe(true);
  });

  it("B17: closing the window asks while a time is being typed, and Save takes it", async () => {
    const d = await editor();
    fireEvent.click(row("2"));
    type(field("Start"), "0:04.5");
    expect(d.window.held).toBeTruthy();
    act(() => d.window.held!());
    const ask = await waitFor(() => { const q = [...document.querySelectorAll("[role=alertdialog],[role=dialog]")].at(-1); if (!q) throw new Error("no question"); return q as HTMLElement; });
    fireEvent.click(within(ask).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(d.projects.saved.at(-1)?.lines[1].startMs).toBe(4_500));
  });

  it("B18: a save keeps the space just typed, and what is typed while it saves", async () => {
    const d = await editor();
    const save = d.projects.saveScript.bind(d.projects);
    // As the core does it: texts are saved without the spaces around them.
    let go = () => {};
    d.projects.saveScript = async (id, s) => { await new Promise<void>((done) => { go = done; }); return save(id, { ...s, lines: s.lines.map((l) => ({ ...l, text: l.text.trim() })) }); };
    fireEvent.click(row("2"));
    type(text(), "Hello ");
    ctrl("s", text());
    await act(async () => go());
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(text().value).toBe("Hello ");
    await waitFor(() => expect(button("Save").disabled).toBe(true));
    type(text(), "Hello world");
    ctrl("s", text());
    type(text(), "Hello world, again");
    await act(async () => go());
    await waitFor(() => expect(d.projects.saved).toHaveLength(2));
    expect(text().value).toBe("Hello world, again");
    await waitFor(() => expect(button("Save").disabled).toBe(false));
  });

  it("B40: Esc gives up a typed time, and the arrows count from it", async () => {
    await editor();
    fireEvent.click(row("2"));
    type(field("Start"), "0:05.0");
    key("Escape", field("Start"));
    expect(field("Start").value).toBe("0:04.0");
    fireEvent.blur(field("Start"));
    expect(button("Save").disabled).toBe(true);
    type(field("Start"), "0:05.0");
    key("ArrowUp", field("Start"));
    expect(field("Start").value).toBe("0:05.1");
  });

  it("B41: the message for a wrong time scrolls into view", async () => {
    await editor();
    const seen: Element[] = [];
    Element.prototype.scrollIntoView = function () { seen.push(this); };
    fireEvent.click(row("2"));
    type(field("End"), "abc");
    key("Enter", field("End"));
    expect(seen.at(-1)).toBe(screen.getByText("Type a time like 1:23.4."));
  });
});

describe("undo", () => {
  it("B36: a change that changes nothing is no step, and keeps Redo", async () => {
    await editor();
    fireEvent.click(row("2"));
    type(text(), "Changed.");
    act(() => text().blur());
    fireEvent.click(row("2"));
    for (let i = 0; i < 3; i++) key("i", document.body);
    ctrl("z", document.body);
    expect(text().value).toBe("Two.");
    key("i", document.body);
    ctrl("y", document.body);
    expect(text().value).toBe("Changed.");
  });

  it("B36: nor is a line dragged there and back", async () => {
    await editor();
    fireEvent.click(row("2"));
    type(text(), "Changed.");
    drag("5", 80, 0, true);
    at("pointermove", 41 * PX, 117, window);
    at("pointerup", 41 * PX, 117, window, 0);
    ctrl("z", document.body);
    fireEvent.click(row("2"));
    expect(text().value).toBe("Two.");
  });

  it("B37: picks the line it changed and goes to it", async () => {
    await editor();
    fireEvent.click(row("1"));
    type(text(), "Changed.");
    fireEvent.click(row("5"));
    find("five");
    ctrl("z", document.body);
    expect([picked(), text().value, time()]).toEqual(["1", "One blade.", "0:02.0"]);
  });
});

describe("the timeline", () => {
  const wide = (width: number) => Object.defineProperty(tracks(), "clientWidth", { value: width, configurable: true });
  const wheel = (x: number) => { act(() => { tracks().dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -1, clientX: x, bubbles: true, cancelable: true })); }); };
  const zoom = () => Number((screen.getByLabelText("Zoom") as HTMLInputElement).value);

  it("B15: zooming keeps the spot under the mouse, and the slider the middle", async () => {
    await editor();
    wide(980);
    tracks().scrollLeft = 1_200;
    // 400 px into the tracks: 0:40.
    wheel(580);
    expect(zoom()).toBe(50);
    expect(tracks().scrollLeft).toBe(40 * 50 - 400);
    fireEvent.change(screen.getByLabelText("Zoom"), { target: { value: "100" } });
    expect(tracks().scrollLeft).toBe(40 * 100 - 400);
  });

  it("B19: a moved line's start snaps too", async () => {
    const d = await editor();
    fireEvent.click(row("4"));
    // 5 from 0:40 to 4 px past line 4's end, 0:14.
    drag("5", -26 * PX + 4);
    expect((await saved(d))["5"]).toMatchObject({ startMs: 14_000, endMs: 16_000 });
  });

  it("B20: a line dragged straight down keeps its time, also when the hand slips a little", async () => {
    const d = await editor();
    fireEvent.click(row("2"));
    // The playhead, 6 px after the line's end, would pull it.
    fireEvent.click(track("Quill"), { clientX: 3.15 * PX });
    drag("1", 4, 34);
    expect((await saved(d))["1"]).toMatchObject({ character: "b", startMs: 2_000, endMs: 3_000 });
  });

  it("B21: a line lands on the track under the mouse, also many tracks down", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `Person ${i}`, colour: "#8B5CF6" }));
    const d = await editor({ characters: [...SCRIPT.characters, ...many], lines: SCRIPT.lines });
    drag("1", 0, 11 * 34);
    expect((await saved(d))["1"].character).toBe("c8");
    // A track is as high as the stylesheet says.
    expect(css).toMatch(/\n\.tl-lane\{[^}]*height:34px/);
  });

  it("B23: a click that slips a little leaves the ticks", async () => {
    await editor();
    tick(1, 2);
    laidOut();
    const empty = track("Quill");
    at("pointerdown", 1_000, 0, empty); at("pointermove", 1_004, 0, empty); at("pointerup", 1_004, 0, empty, 0);
    expect(ticked()).toEqual(["1", "2"]);
    // Dragged out and back again too.
    at("pointerdown", 1_000, 0, empty); at("pointermove", 1_700, 0, empty);
    expect(ticked()).toEqual(["5"]);
    at("pointermove", 1_004, 0, empty); at("pointerup", 1_004, 0, empty, 0);
    expect(ticked()).toEqual(["1", "2"]);
  });

  const playing = () => { vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(); act(() => { fireEvent.play(video()); }); };
  const now = (s: number) => act(() => { video().currentTime = s; fireEvent.timeUpdate(video()); });

  it("B31: a line that loops doesn't pull the timeline back with Follow playhead off", async () => {
    await editor();
    fireEvent.click(row("1"));
    press("Loop line");
    wide(580);
    playing();
    now(2.9);
    tracks().scrollLeft = 1_500;
    now(2);
    expect(tracks().scrollLeft).toBe(1_500);
    fireEvent.click(row("3"));
    expect(tracks().scrollLeft).toBeLessThan(400);
  });

  it("B44: Play line stops at the End the line has by then", async () => {
    await editor();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((f) => frames.push(f));
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    fireEvent.contextMenu(block("2"));
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    menu("Play line");
    act(() => { fireEvent.play(video()); });
    type(field("End"), "0:05.0");
    key("Enter", field("End"));
    const at = (s: number) => { video().currentTime = s; act(() => { frames.splice(0).forEach((f) => f(0)); }); };
    at(4.9);
    expect(pause).not.toHaveBeenCalled();
    at(5.05);
    expect(pause).toHaveBeenCalled();
  });

  it("B45: it stays put while a part is picked", async () => {
    await editor();
    fireEvent.click(screen.getByLabelText("Follow playhead"));
    wide(580);
    laidOut();
    playing();
    at("pointerdown", 100, 0, track("Quill")); at("pointermove", 300, 0, track("Quill"));
    now(30);
    expect(tracks().scrollLeft).toBe(0);
  });

  it("B46: zooming is ignored during a drag", async () => {
    await editor();
    drag("5", 40, 0, true);
    wheel(400);
    expect(zoom()).toBe(40);
    at("pointerup", 0, 0, window, 0);
    wheel(400);
    expect(zoom()).toBe(50);
  });

  it("B47: a right-click during a drag opens no menu", async () => {
    await editor();
    drag("5", 40, 0, true);
    fireEvent.contextMenu(block("2"));
    fireEvent.contextMenu(row("2"));
    expect(screen.queryByRole("menu")).toBeNull();
    at("pointerup", 0, 0, window, 0);
    fireEvent.contextMenu(block("2"));
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});

describe("a long video (B33)", () => {
  const LONG: Script = { ...SCRIPT, lines: Array.from({ length: 300 }, (_, i) => ({ id: `l${i}`, character: "v", startMs: i * 200, endMs: i * 200 + 200, text: `Line ${i}` })) };

  it("the timeline draws only the lines and time marks near the view, and the picked line", async () => {
    await editor(LONG);
    Object.defineProperty(tracks(), "clientWidth", { value: 400, configurable: true });
    fireEvent.scroll(tracks());
    // 800 px of 2,400: 20 s of 60.
    expect(document.querySelectorAll(".tl-block").length).toBeLessThan(110);
    expect(document.querySelectorAll(".tl-tick").length).toBeLessThan(12);
    fireEvent.click(row("l299"));
    expect(document.querySelector(".tl-block[aria-pressed=true]")).toBeTruthy();
  });

  it("the page isn't styled again for every key, and rows out of view aren't laid out (stylesheet rules)", () => {
    // `:has()` on any element at all is checked on every element, at every change.
    expect(css).not.toMatch(/[}\n]:has\(/);
    expect(css).toMatch(/\.ed-lines>\.ed-row\{content-visibility:auto/);
  });
});

describe("the page (stylesheet rules)", () => {
  it("B30: rows aren't highlighted as text, which Ctrl+C would copy in place of the lines", () => {
    expect(css).toMatch(/\n\.ed-row\{[^}]*;user-select:none/);
  });

  it("B32: the timeline can be as high as the video and the line's form leave room for", async () => {
    await editor();
    const box = screen.getByRole("region", { name: "Timeline" }).parentElement!;
    expect(box.getAttribute("style")).toMatch(/424px/);
    expect(css).toMatch(/\n\.footer\{[^}]*height:60px/);
  });
});
