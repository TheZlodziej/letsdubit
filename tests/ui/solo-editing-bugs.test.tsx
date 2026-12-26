// Bugs the solo editing test round found (16 Dec), one test each: docs/tasks/editor-feedback/bugs.md.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { shifted } from "../../client/ui/src/features/editor/cuts";
import { openPlay } from "./fakes/play";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [
    { id: "a", character: "v", startMs: 2_000, endMs: 3_000, text: "Early." },
    { id: "b", character: "v", startMs: 20_000, endMs: 22_120, text: "There. The reactor is stable again." },
  ],
};

async function editor(script: Script = SCRIPT) {
  const d = desktop();
  d.projects.rows = [{ ...PILOT }];
  d.projects.scripts.p = script;
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
  const tl = screen.getByRole("region", { name: "Timeline" });
  for (const el of tl.querySelectorAll("[data-original], [data-track], [data-ruler]")) (el as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
  return { d, tl };
}
const o = () => document.querySelector("[data-original]") as HTMLElement;
const ev = (type: string, s: number, el: Element = o()) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
const pick = (a: number, b: number) => { ev("pointerdown", a); ev("pointermove", b); ev("pointerup", b); };
const del = (a: number, b: number) => { pick(a, b); fireEvent.keyDown(document.body, { key: "Delete" }); };
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;

describe("Solo editing bugs, 16 Dec", () => {
  it("B1: the editor loads the video afresh every time it opens, not a cached copy from before a cut", async () => {
    await editor();
    const first = video().getAttribute("src");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit Pilot" }));
    expect((await screen.findByLabelText("Pilot video")).getAttribute("src")).not.toBe(first);
  });

  it("B2: closing the window with unsaved changes asks first", async () => {
    const { d } = await editor();
    del(5, 8);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(d.window.calls).not.toContain("close");
    fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    expect(d.window.calls).toContain("close");
  });

  it("B3: the Save question shows the times a shortened line has in the saved video", async () => {
    await editor();
    del(12, 17);
    del(17.5, 21);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // 12 to 21 goes (the 0.5 s left between the two parts too): the line's 21–22.1 becomes 12–13.1.
    expect(screen.getByRole("alertdialog").querySelector("[data-hit=short] .hit-to")!.textContent).toBe("0:12.0–0:13.1");
    expect(shifted(21_000, [[12_000, 21_000]])).toBe(12_000);
  });

  it("B4: the preview also skips a short bit left between two deleted parts, as saving does", async () => {
    await editor();
    del(12, 17);
    del(17.5, 21);
    const v = video();
    v.currentTime = 17.2;
    act(() => { v.dispatchEvent(new Event("play")); });
    await waitFor(() => expect(v.currentTime).toBe(21));
  });

  it("B5: Discard lets go of a picked range", async () => {
    const { tl } = await editor();
    del(5, 8);
    pick(10, 12);
    expect(within(tl).getByRole("button", { name: "Delete 0:10.0–0:12.0" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(within(tl).queryByRole("button", { name: "Delete 0:10.0–0:12.0" })).toBeNull();
  });

  it("B6: pressing a line's track lets go of a picked deleted part, so Delete doesn't bring it back", async () => {
    const { tl } = await editor();
    del(5, 8);
    ev("pointerdown", 6); ev("pointerup", 6);
    expect(within(tl).getByRole("button", { name: /^Undo delete/ })).toBeTruthy();
    ev("pointerdown", 20, tl.querySelector("[data-track]")!);
    expect(within(tl).queryByRole("button", { name: /^Undo delete/ })).toBeNull();
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(1);
  });

  it("B7: leaving while the new video is made doesn't warn about losing changes", async () => {
    const { d } = await editor();
    del(5, 8);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
    await screen.findByText("Making the video without the cut parts");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.queryByText("Leave without saving?")).toBeNull();
  });

  it("B8: deleting the whole video is refused before the \"can't be undone\" question", async () => {
    await editor();
    del(0, 32.6);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("That would delete the whole video. Keep at least 1 second.")).toBeTruthy();
  });

  it("B9: a playhead inside a part being deleted moves past its end", async () => {
    await editor();
    pick(10, 14);
    // Picking puts the playhead at the start of the part.
    expect(video().currentTime).toBe(10);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(video().currentTime).toBe(14);
  });

  it("B10: Play is marked in the sidebar on its own page (was Host a party, DUB-36)", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await openPlay();
    expect(screen.getByRole("link", { name: "Play" }).getAttribute("aria-current")).toBe("page");
  });
});

const THREE: Script = {
  characters: [{ id: "c1", name: "Voice 1", colour: "#8B5CF6" }, { id: "c2", name: "Voice 2", colour: "#EC4899" }, { id: "c3", name: "Voice 3", colour: "#14B8A6" }],
  lines: [
    { id: "l1", character: "c1", startMs: 1_000, endMs: 2_000, text: "One." },
    { id: "l2", character: "c2", startMs: 3_000, endMs: 4_000, text: "Two." },
    { id: "l3", character: "c3", startMs: 5_000, endMs: 6_000, text: "Three." },
    { id: "l4", character: "c2", startMs: 7_000, endMs: 8_000, text: "Four." },
    { id: "l5", character: "c3", startMs: 9_000, endMs: 10_000, text: "Five." },
  ],
};
const row = (id: string) => document.querySelector(`.ed-lines [data-line="${id}"]`) as HTMLElement;
const ids = () => [...document.querySelectorAll(".ed-lines [data-line]")].map((r) => r.getAttribute("data-line"));
const picked = () => document.querySelector(".ed-lines [aria-selected=true]")?.getAttribute("data-line") ?? null;
const search = (q: string) => fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: q } });

describe("Solo editing bugs, 16 Dec: ticking", () => {
  it("B11: Remove counts and removes only ticked lines the search shows", async () => {
    await editor(THREE);
    fireEvent.click(row("l2"));
    fireEvent.click(row("l4"), { ctrlKey: true });
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
    search("voice 3");
    expect(screen.queryByRole("button", { name: "Remove 2 lines" })).toBeNull();
    search("");
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
  });

  it("B12: ↓ and Shift+click go through the lines the search shows", async () => {
    await editor(THREE);
    search("voice 3");
    fireEvent.click(row("l3"));
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(picked()).toBe("l5");
    fireEvent.click(row("l3"));
    fireEvent.click(row("l5"), { shiftKey: true });
    search("");
    expect([...document.querySelectorAll(".ed-lines [data-ticked]")].map((r) => r.getAttribute("data-line"))).toEqual(["l3", "l5"]);
  });

  it("B13: with one line ticked, Remove removes that line, not the picked one", async () => {
    await editor(THREE);
    fireEvent.click(row("l2"));
    fireEvent.click(row("l4"), { ctrlKey: true });
    fireEvent.click(row("l2"), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove line" }));
    expect(ids()).toEqual(["l1", "l2", "l3", "l5"]);
  });

  it("B14: a line's checkbox ticks only that line", async () => {
    await editor(THREE);
    fireEvent.click(row("l2"));
    fireEvent.click(screen.getByLabelText("Tick line 4"));
    expect([...document.querySelectorAll(".ed-lines [data-ticked]")].map((r) => r.getAttribute("data-line"))).toEqual(["l4"]);
  });

  it("B15: a tick on a line Ctrl+Z took away no longer counts", async () => {
    await editor(THREE);
    fireEvent.click(row("l1"));
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    const added = picked()!;
    fireEvent.click(row("l3"), { ctrlKey: true });
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(ids()).not.toContain(added);
    expect(screen.queryByRole("button", { name: "Remove 2 lines" })).toBeNull();
  });

  it("B20: a merged character's tick goes with it", async () => {
    await editor(THREE);
    const chars = screen.getByRole("listbox", { name: "Characters" });
    fireEvent.click(within(chars).getByText("Voice 2"));
    fireEvent.click(screen.getByLabelText("Tick Voice 1"));
    fireEvent.click(screen.getByLabelText("Tick Voice 3"));
    expect(screen.getByRole("button", { name: "Remove 2 characters" })).toBeTruthy();
    // The dialog names them as chips (Jakub, 17 Dec 12:40).
    fireEvent.click(screen.getByRole("button", { name: "Remove 2 characters" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove 2 characters?" });
    expect([...ask.querySelectorAll(".role-tag:not([data-role])")].map((t) => t.textContent)).toEqual(["Voice 1", "Voice 3"]);
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    // With two ticked, the menu only offers Merge selected (DUB-63), so one tick is left for Merge into.
    fireEvent.click(screen.getByLabelText("Tick Voice 3"));
    fireEvent.contextMenu(within(chars).getByText("Voice 1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Merge into" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Voice 2" }));
    expect(screen.queryByLabelText("Tick Voice 1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove 2 characters" })).toBeNull();
    // Voice 2 and Voice 3 are all there is, but only Voice 3 is ticked.
    expect((screen.getByLabelText("Tick all characters") as HTMLInputElement).checked).toBe(false);
  });

  it("B21: a character's checkbox ticks only that character", async () => {
    await editor(THREE);
    const chars = screen.getByRole("listbox", { name: "Characters" });
    fireEvent.click(within(chars).getByText("Voice 2"));
    fireEvent.click(screen.getByLabelText("Tick Voice 1"));
    expect([...chars.querySelectorAll("[data-ticked]")].map((r) => r.textContent)).toEqual([expect.stringContaining("Voice 1")]);
  });
});

describe("Solo editing bugs, 16 Dec: long text and focus", () => {
  it("B16: a merge that would make a line over 500 letters is refused, saying why", async () => {
    const long = (id: string, at: number) => ({ id, character: "c1", startMs: at, endMs: at + 1_000, text: "x".repeat(300) });
    await editor({ ...THREE, lines: [long("l1", 1_000), long("l2", 3_000)] });
    fireEvent.click(row("l1"));
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(ids()).toEqual(["l1", "l2"]);
    expect(screen.getByRole("alert").textContent).toBe("Merged, the line would have 601 letters. A line can have 500 at most.");
  });

  it("B18: the stylesheet wraps a long word in the subtitle and keeps it to 3 lines", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.stage-sub\{[^}]*overflow-wrap:anywhere[^}]*-webkit-line-clamp:3/);
  });

  it("B19: focus follows the picked line when ↓ moves on from a clicked row", async () => {
    await editor(THREE);
    row("l1").focus();
    fireEvent.click(row("l1"));
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("l3"));
  });
});

describe("Solo editing bugs, 16 Dec: small window", () => {
  it("B17: the stylesheet lets the lines toolbar wrap and keeps Search wide enough to read", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.ed-tools\{[^}]*flex-wrap:wrap/);
    expect(css).toMatch(/\.ed-search\{[^}]*min-width:130px/);
  });

  it("B22: in the smallest window the lines column gives way, not the video's 480 px", async () => {
    await editor(THREE);
    expect((document.querySelector(".editor-body") as HTMLElement).style.gridTemplateColumns).toMatch(/^minmax\(min\(300px, 100% - 481px\), \d+px\) 1px minmax\(480px, 1fr\)$/);
  });

  it("B23: a resize starts from the size the panel is drawn at, not a saved size the window can't hold", async () => {
    localStorage.setItem("letsdubit.editor.sizes", JSON.stringify({ w: 900 }));
    try {
      await editor(THREE);
      const bar = screen.getByRole("separator", { name: "Resize lines panel" });
      (bar.previousElementSibling as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 400, top: 0, bottom: 500, width: 400, height: 500, x: 0, y: 0, toJSON() {} });
      fireEvent(bar, new MouseEvent("pointerdown", { bubbles: true, clientX: 400, buttons: 1 }));
      fireEvent(bar, new MouseEvent("pointermove", { bubbles: true, clientX: 380, buttons: 1 }));
      expect(bar.getAttribute("aria-valuenow")).toBe("380");
    } finally { localStorage.removeItem("letsdubit.editor.sizes"); }
  });
});

describe("Solo editing bugs, 16 Dec: timeline", () => {
  const block = (tl: HTMLElement, text: string) => within(tl).getByRole("button", { name: new RegExp(`: ${text}$`) });

  it("B24: the last pressed line is drawn over a line it overlaps", async () => {
    const { tl } = await editor({ ...THREE, lines: [{ ...THREE.lines[0], endMs: 6_000 }, { ...THREE.lines[1], character: "c1", startMs: 4_000 }] });
    const one = block(tl, "One."), two = block(tl, "Two.");
    fireEvent(one, new MouseEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, clientX: 50 }));
    fireEvent(window, new MouseEvent("pointerup", { bubbles: true }));
    expect(one.hasAttribute("data-top")).toBe(true);
    expect(two.hasAttribute("data-top")).toBe(false);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-block\[data-top\]\{z-index:1\}/);
  });

  it("B25: right-clicking a line keeps the playhead, so Split at playhead splits where it's drawn", async () => {
    const { tl } = await editor({ ...THREE, lines: [{ ...THREE.lines[0], startMs: 8_900, endMs: 14_900 }] });
    fireEvent.click(tl.querySelector("[data-ruler]")!, { clientX: 11 * 40 });
    expect(video().currentTime).toBe(11);
    fireEvent.contextMenu(block(tl, "One."), { clientX: 12 * 40 });
    expect(video().currentTime).toBe(11);
    expect((screen.getByRole("menuitem", { name: "Split at playhead" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("B26: right-clicking the ruler doesn't move the playhead", async () => {
    const { tl } = await editor();
    fireEvent.click(tl.querySelector("[data-ruler]")!, { clientX: 3 * 40 });
    fireEvent(tl.querySelector("[data-ruler]")!, new MouseEvent("pointerdown", { bubbles: true, button: 2, buttons: 2, clientX: 20 * 40 }));
    expect(video().currentTime).toBe(3);
  });

  it("B27: a character called Unassigned doesn't take the real Unassigned lane's menu", async () => {
    const { tl } = await editor({ ...THREE, characters: [...THREE.characters.slice(0, 2), { id: "c3", name: "Unassigned", colour: "#14B8A6" }] });
    const lanes = tl.querySelectorAll("[data-lane=Unassigned]");
    expect(lanes).toHaveLength(2);
    fireEvent.contextMenu(lanes[1].querySelector(".tl-label") ?? lanes[1], { clientX: 20 * 40 });
    expect(screen.getByRole("menuitem", { name: "Add line here" })).toBeTruthy();
  });

  it("B28: Enter on a focused line block picks it", async () => {
    const { tl } = await editor(THREE);
    fireEvent.click(block(tl, "Three."), { detail: 0 });
    expect(picked()).toBe("l3");
  });

  it("B30: dragging in the colour picker is one undo step", async () => {
    await editor(THREE);
    const sw = screen.getByLabelText("Colour of Voice 1");
    for (const c of ["#111111", "#222222", "#333333"]) fireEvent.change(sw, { target: { value: c } });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect((screen.getByLabelText("Colour of Voice 1") as HTMLInputElement).value).toBe("#8b5cf6");
  });

  it("B32: the characters table is tall enough for three rows by default", async () => {
    await editor(THREE);
    expect(screen.getByRole("separator", { name: "Resize characters table" }).getAttribute("aria-valuenow")).toBe("184");
  });
});

describe("Solo editing bugs, 16 Dec: menus", () => {
  it("B29: leaving a submenu with ← puts focus back on its item; Escape puts it back on what opened the menu", async () => {
    await editor(THREE);
    const chars = screen.getByRole("listbox", { name: "Characters" });
    const opener = within(chars).getByRole("button", { name: "Rename Voice 1" });
    opener.focus();
    fireEvent.contextMenu(within(chars).getByText("Voice 1"));
    const merge = screen.getByRole("menuitem", { name: "Merge into" });
    merge.focus();
    fireEvent.keyDown(merge, { key: "ArrowRight" });
    const first = screen.getByRole("menuitem", { name: "Voice 2" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Merge into" }));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });
});

describe("Solo editing bugs, 16 Dec: scrubbing", () => {
  it("B31: scrubbing the ruler past the visible edge doesn't scroll the time out from under the pointer", async () => {
    const { tl } = await editor();
    const sc = tl.querySelector(".tl-scroll") as HTMLElement;
    Object.defineProperty(sc, "clientWidth", { configurable: true, value: 400 });
    sc.scrollLeft = 0;
    const ruler = tl.querySelector("[data-ruler]")!;
    fireEvent(ruler, new MouseEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, clientX: 200 }));
    fireEvent(ruler, new MouseEvent("pointermove", { bubbles: true, buttons: 1, clientX: 600 }));
    expect(sc.scrollLeft).toBe(0);
    fireEvent(ruler, new MouseEvent("pointerup", { bubbles: true }));
  });
});
