// DUB-88: Duplicate, and acting on the lines in a picked part of the video. docs/tasks/range-actions/design.md.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { duplicateLines } from "../../client/ui/src/features/editor/script";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }, { id: "n", name: "Nyx", colour: "#EC8443" }],
  lines: [
    { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "One." },
    { id: "2", character: "b", startMs: 4_000, endMs: 6_000, text: "Two." },
    { id: "3", character: "v", startMs: 10_000, endMs: 12_000, text: "Three." },
  ],
};

async function editor() {
  const d = desktop();
  d.projects.rows = [{ ...PILOT }];
  d.projects.scripts.p = structuredClone(SCRIPT);
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(document.querySelector(".tl-block")).toBeTruthy());
  const tl = screen.getByRole("region", { name: "Timeline" });
  for (const el of tl.querySelectorAll("[data-original], [data-track]")) (el as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 1320, top: 0, bottom: 26, width: 1320, height: 26, x: 0, y: 0, toJSON() {} });
}
const track = (name: string) => document.querySelector(`[data-lane="${name}"] [data-track]`) as HTMLElement;
const original = () => document.querySelector("[data-original]") as HTMLElement;
const block = (text: string) => screen.getByRole("button", { name: new RegExp(`^Line at .*: ${text}`) });
// 40 px a second. jsdom has no PointerEvent: mouse events of the pointer types carry clientX.
const ev = (type: string, s: number, el: Element) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
const drag = (a: number, b: number, el: Element) => { ev("pointerdown", a, el); ev("pointermove", b, el); ev("pointerup", b, el); ev("click", b, el); };
const rightClick = (el: Element, s: number) => fireEvent.contextMenu(el, { clientX: s * 40 });
const items = () => screen.queryAllByRole("menuitem").map((m) => m.textContent);
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
const close = () => fireEvent.keyDown(document.body, { key: "Escape" });
const rows = () => [...document.querySelectorAll<HTMLElement>(".ed-lines [data-line]")];
const row = (text: string) => rows().find((r) => r.textContent!.includes(text))!;
const ticked = () => rows().filter((r) => "ticked" in r.dataset).map((r) => r.textContent!.match(/[A-Z][a-z]+\.$/)![0]);
const range = () => document.querySelector("[data-range]");

const RANGE = ["Delete 0:01.0 to 0:07.0", "Move to", "Duplicate selected", "Merge selected", "Remove selected"];

describe("\"selection should select lines\" (Jakub, 22 Dec)", () => {
  it("a part picked on any track ticks the lines it touches, on every track", async () => {
    await editor();
    drag(2.5, 4.5, track("Unassigned"));
    expect(ticked()).toEqual(["One.", "Two."]);
  });

  it("only the lines the drag ends up over; a press elsewhere, Escape or deleting the part unticks them", async () => {
    await editor();
    const t = track("Nyx");
    ev("pointerdown", 1, t); ev("pointermove", 13, t);
    expect(ticked()).toHaveLength(3);
    ev("pointermove", 7, t); ev("pointerup", 7, t);
    expect(ticked()).toEqual(["One.", "Two."]);
    drag(20, 20, t);
    expect(ticked()).toEqual([]);
    drag(1, 7, t); close();
    expect([ticked(), range()]).toEqual([[], null]);
    drag(1, 7, t);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect([ticked(), range()]).toEqual([[], null]);
  });

  it("a drag too short to be a part leaves nothing ticked", async () => {
    await editor();
    drag(2.5, 2.6, track("Nyx"));
    expect([ticked(), range()]).toEqual([[], null]);
  });

  it("lines the search hides aren't ticked", async () => {
    await editor();
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "Two" } });
    drag(1, 7, track("Nyx"));
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "" } });
    expect(ticked()).toEqual(["Two."]);
  });

  it("the Delete key deletes the part of the video only, not the selected line too", async () => {
    await editor();
    fireEvent.click(row("Three."));
    drag(20, 25, track("Nyx"));
    // The menu opened and closed: the timeline alone was drawn again, which put its keys after the editor's.
    rightClick(track("Nyx"), 22);
    close();
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(document.querySelectorAll("[data-cut].tl-cut")).toHaveLength(1);
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("\"when you selecting a range, show only range context menu\" (Jakub, 22 Dec)", () => {
  it("the same menu on a line, an empty track and Original inside the part", async () => {
    await editor();
    drag(1, 7, track("Nyx"));
    for (const [el, s] of [[block("Two"), 5], [track("Unassigned"), 5], [original(), 5]] as const) {
      rightClick(el, s);
      expect(items()).toEqual(RANGE);
      close();
    }
  });

  it("one line in it: Duplicate line and Remove line; none: only Delete", async () => {
    await editor();
    drag(9, 13, track("Nyx"));
    rightClick(track("Nyx"), 10);
    expect(items()).toEqual(["Delete 0:09.0 to 0:13.0", "Move to", "Duplicate line", "Remove line"]);
    close();
    drag(20, 25, track("Nyx"));
    rightClick(track("Nyx"), 22);
    expect(items()).toEqual(["Delete 0:20.0 to 0:25.0"]);
  });

  it("outside the part the usual menus show", async () => {
    await editor();
    drag(1, 7, track("Nyx"));
    rightClick(original(), 20);
    expect(items()).toEqual(["Delete from the start to here", "Delete from here to the end"]);
    close();
  });
});

describe("\"add option to remove lines in selected range too … like merge to person 3\" (Jakub, 22 Dec)", () => {
  const inMenu = async () => { await editor(); drag(1, 7, track("Nyx")); rightClick(track("Nyx"), 5); };

  it("Remove selected asks, then removes them, and the part goes", async () => {
    await inMenu();
    choose("Remove selected");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove lines" }));
    expect(rows().map((r) => r.dataset.line)).toEqual(["3"]);
    expect(range()).toBeNull();
  });

  it("Move to gives them all to one character, in one step", async () => {
    await inMenu();
    choose("Move to");
    expect(items()).toEqual(expect.arrayContaining(["New character…", "Vela", "Bolt", "Nyx"]));
    choose("Nyx");
    expect(track("Nyx").querySelectorAll(".tl-block")).toHaveLength(2);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(track("Nyx").querySelectorAll(".tl-block")).toHaveLength(0);
  });

  it("Move to › New character… gives them all to one new character", async () => {
    await inMenu();
    choose("Move to");
    choose("New character…");
    expect(track("Person 1").querySelectorAll(".tl-block")).toHaveLength(2);
  });

  it("Merge selected makes them one line, and the part goes", async () => {
    await inMenu();
    choose("Merge selected");
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain("One. Two.");
    expect(range()).toBeNull();
  });

  it("in the list, Move to moves every ticked line, but only the right-clicked one when it isn't ticked", async () => {
    await editor();
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 2"));
    fireEvent.contextMenu(row("Three."));
    choose("Move to"); choose("Bolt");
    expect(track("Bolt").querySelectorAll(".tl-block")).toHaveLength(2);
    fireEvent.contextMenu(row("One."));
    choose("Move to"); choose("Nyx");
    expect(track("Nyx").querySelectorAll(".tl-block")).toHaveLength(2);
  });
});

describe("\"lines editor - duplicate button\" (Jakub, 22 Dec)", () => {
  it("copies the selected line to right after it, picks the copy, and Ctrl+Z undoes it", async () => {
    await editor();
    expect((screen.getByRole("button", { name: "Duplicate line" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(row("Two."));
    fireEvent.click(screen.getByRole("button", { name: "Duplicate line" }));
    expect(rows()).toHaveLength(4);
    expect(rows()[2].textContent).toContain("0:06.0BoltTwo.");
    expect(rows()[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(rows()).toHaveLength(3);
  });

  it("with lines ticked, copies them all and ticks the copies", async () => {
    await editor();
    drag(1, 7, track("Nyx"));
    fireEvent.click(screen.getByRole("button", { name: "Duplicate 2 lines" }));
    expect(rows()).toHaveLength(5);
    expect(rows().filter((r) => "ticked" in r.dataset).map((r) => r.textContent)).toEqual([expect.stringContaining("0:06.0VelaOne."), expect.stringContaining("0:08.0BoltTwo.")]);
  });

  it("with no room before the video's end, the copy goes right before the line", () => {
    const s: Script = { characters: [], lines: [{ id: "x", character: null, startMs: 8_000, endMs: 10_000, text: "End." }] };
    expect(duplicateLines(s, ["x"], 10_500)![1][0]).toMatchObject({ startMs: 6_000, endMs: 8_000 });
    expect(duplicateLines(s, ["x"], 12_000)![1][0]).toMatchObject({ startMs: 10_000, endMs: 12_000 });
    expect(duplicateLines(s, [], 12_000)).toBeNull();
  });
});

describe("\"remove \"move playhead here\" option in context menu\" (Jakub, 22 Dec)", () => {
  it("no menu on the timeline has it, and the ruler opens no empty menu", async () => {
    await editor();
    rightClick(track("Nyx"), 20);
    expect(items()).toEqual(["Add line here for Nyx"]);
    close();
    rightClick(original(), 20);
    expect(items()).not.toContain("Move playhead here");
    close();
    rightClick(document.querySelector("[data-ruler]")!, 20);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
