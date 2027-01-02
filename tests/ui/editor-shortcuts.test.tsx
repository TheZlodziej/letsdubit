// DUB-53: keyboard shortcuts in the line editor (Jakub, 20 Dec 14:00), with the platform's own
// modifier: ⌘ on macOS, Ctrl elsewhere. docs/tasks/editor-shortcuts/design.md.
import { globSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { copyLines, pasteLines } from "../../client/ui/src/features/editor/script";
import { About } from "../../client/ui/src/features/settings/About";
import { desktop } from "./fakes/platform";

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "q", name: "Quiet", colour: "#2FBAA4" }],
  lines: [
    { id: "a", character: "v", startMs: 2_000, endMs: 3_000, text: "Early." },
    { id: "b", character: "v", startMs: 5_000, endMs: 6_000, text: "Later." },
    { id: "c", character: null, startMs: 20_000, endMs: 22_000, text: "There." },
  ],
};

async function editor(script: Script = SCRIPT, name = "Pilot") {
  const d = desktop();
  d.projects.rows = [{ id: "p", name, lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null } as Project];
  d.projects.scripts.p = structuredClone(script);
  render(<App platform={d.platform} />);
  const row = await screen.findByText(name, { selector: "[data-name]" });
  fireEvent.click(within(row.closest(".tr") as HTMLElement).getByRole("button", { name: `Edit ${name}` }));
  await screen.findByLabelText(`${name} video`);
  await waitFor(() => expect(rows().length).toBe(script.lines.length));
  return d;
}
const list = () => screen.getByRole("listbox", { name: "Lines" });
const rows = () => within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option");
const row = (text: string) => rows().find((r) => r.textContent?.includes(text)) as HTMLElement;
const texts = () => rows().map((r) => r.textContent);
const press = (key: string, o: KeyboardEventInit = {}, at: Element = document.body) => fireEvent.keyDown(at, { key, ...o });
const mod = (key: string, o: KeyboardEventInit = {}) => press(key, { ctrlKey: true, ...o });
const status = () => document.querySelector(".footer-status")!.textContent ?? "";

function onMac(mac: boolean) {
  Object.defineProperty(navigator, "platform", { value: mac ? "MacIntel" : "Win32", configurable: true });
}
afterEach(() => onMac(false));

describe("Keyboard shortcuts in the line editor (DUB-53)", () => {
  it("Delete removes the selected line, Backspace too (the Delete key on a Mac)", async () => {
    await editor();
    fireEvent.click(row("Early."));
    press("Delete");
    expect(texts().some((t) => t?.includes("Early."))).toBe(false);
    fireEvent.click(row("Later."));
    press("Backspace");
    expect(rows()).toHaveLength(1);
  });

  it("Delete with 2 or more lines ticked asks first, like Remove", async () => {
    await editor();
    fireEvent.click(row("Early."));
    fireEvent.click(row("Later."), { ctrlKey: true });
    press("Delete");
    const ask = screen.getByRole("alertdialog");
    expect(ask.textContent).toContain("Remove 2 lines?");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove lines" }));
    expect(rows()).toHaveLength(1);
  });

  it("keys typed in a field stay in the field", async () => {
    await editor();
    fireEvent.click(row("Early."));
    const text = screen.getByLabelText("Text");
    press("Delete", {}, text);
    press("Backspace", {}, text);
    // Ctrl+X, Ctrl+A and Ctrl+V in the text box are the box's own.
    fireEvent.keyDown(text, { key: "x", ctrlKey: true });
    fireEvent.keyDown(text, { key: "a", ctrlKey: true });
    fireEvent.keyDown(text, { key: "v", ctrlKey: true });
    expect(rows()).toHaveLength(3);
    expect(list().querySelector("[data-ticked]")).toBeNull();
  });

  it("Delete on a character that has lines asks first; one without lines goes straight away", async () => {
    await editor();
    const chars = screen.getByRole("listbox", { name: "Characters" });
    fireEvent.click(within(chars).getByRole("option", { name: /Quiet/ }));
    press("Delete");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(chars).queryByRole("option", { name: /Quiet/ })).toBeNull();
    fireEvent.click(within(chars).getByRole("option", { name: /Vela/ }));
    press("Delete");
    expect(screen.getByRole("alertdialog").textContent).toContain("Remove Vela?");
    expect(rows()).toHaveLength(3);
  });

  it("Ctrl+X cuts the ticked lines without asking; Ctrl+V pastes them at the playhead with their gap and characters", async () => {
    const d = await editor();
    fireEvent.click(row("Early."));
    fireEvent.click(row("Later."), { ctrlKey: true });
    mod("x");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(d.clipboard.text).toContain("Early.");
    expect(d.clipboard.text).toContain("Vela");
    fireEvent.click(row("There."));
    mod("v");
    expect(rows()).toHaveLength(3);
    // At 0:20.0 (the playhead) and 3 s later, as they were.
    const early = row("Early."), later = row("Later.");
    expect(early.textContent).toContain("0:20.0");
    expect(later.textContent).toContain("0:23.0");
    expect(early.textContent).toContain("Vela");
    // Ctrl+Z takes the paste back, then the cut.
    mod("z");
    expect(rows()).toHaveLength(1);
    mod("z");
    expect(rows()).toHaveLength(3);
  });

  it("Ctrl+C copies the selected line, and it pastes in another project, by character name", async () => {
    await editor();
    fireEvent.click(row("Early."));
    mod("c");
    expect(rows()).toHaveLength(3);
    cleanup();
    await editor({ characters: [{ id: "x", name: "vela", colour: "#E6579F" }], lines: [] }, "Other");
    mod("v");
    expect(rows()).toHaveLength(1);
    expect(row("Early.").textContent).toContain("vela");
  });

  it("Ctrl+A ticks every line the search shows; Esc unticks", async () => {
    await editor();
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "Vela" } });
    (document.activeElement as HTMLElement | null)?.blur();
    mod("a");
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
    press("Escape");
    expect(screen.getByRole("button", { name: "Remove line" })).toBeTruthy();
    expect(list().querySelector("[data-ticked]")).toBeNull();
  });

  it("Ctrl+S saves, also while typing in a field", async () => {
    const d = await editor();
    fireEvent.click(row("Early."));
    const text = screen.getByLabelText("Text");
    fireEvent.change(text, { target: { value: "Sooner." } });
    fireEvent.keyDown(text, { key: "s", ctrlKey: true });
    await waitFor(() => expect(d.projects.scripts.p.lines[0].text).toBe("Sooner."));
    await waitFor(() => expect(status()).toContain("Successfully saved."));
  });

  it("Save's title names its key", async () => {
    await editor();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save.getAttribute("title")).toBe("Save (Ctrl+S)");
  });

  it("on macOS the keys are ⌘: ⌘C, ⌘V, ⌘S in titles, ⌘⇧Z to redo", async () => {
    onMac(true);
    await editor();
    expect(screen.getByRole("button", { name: "Save" }).getAttribute("title")).toBe("Save (⌘S)");
    fireEvent.click(row("Early."));
    press("c", { metaKey: true });
    fireEvent.click(row("There."));
    press("v", { metaKey: true });
    expect(rows()).toHaveLength(4);
    press("z", { metaKey: true });
    expect(status()).toContain("Undone. Press ⌘⇧Z to redo.");
  });

  // Jakub, 2 Jan: "all of the shortcut should use proper one, the same one in settings".
  it("no text has a key of one computer only: it comes from keys.ts, as in Settings", () => {
    const src = resolve(__dirname, "../../client/ui/src");
    for (const file of ["en", "pl"]) expect(readFileSync(join(src, `language/${file}.yaml`), "utf8")).not.toMatch(/\bCtrl\b|⌘|\(Enter\)/);
    const screens = globSync("**/*.tsx", { cwd: src });
    expect(screens.length).toBeGreaterThan(50);
    const named = screens.filter((f) => /["'`>](Ctrl\b|⌘|Enter<)|\["Enter"\]/.test(readFileSync(join(src, f), "utf8")));
    expect(named).toEqual([]);
  });

  it.each([[true, "⌘", "Return"], [false, "Ctrl", "Enter"]])("zoom's title and Settings name the computer's own keys (a Mac: %s)", async (mac, mod, enter) => {
    onMac(mac);
    await editor();
    expect(screen.getByTitle(`Zoom (${mod} + wheel on the timeline)`)).toBeTruthy();
    cleanup();
    render(<About />);
    expect([...document.querySelectorAll("kbd")].map((k) => k.textContent)).toEqual(expect.arrayContaining([enter, mac ? "⌘V" : "Ctrl+V"]));
  });

  it("Remove's title names its key", async () => {
    await editor();
    expect(screen.getByRole("button", { name: "Remove line" }).getAttribute("title")).toBe("Remove line (Delete)");
  });

  it("Ctrl+click and Shift+click on timeline blocks tick lines, as in the list", async () => {
    await editor();
    const tl = screen.getByRole("region", { name: "Timeline" });
    const block = (t: string) => within(tl).getAllByRole("button").find((b) => b.getAttribute("aria-label")?.endsWith(t)) as HTMLElement;
    fireEvent.click(row("Early."));
    // jsdom has no PointerEvent: a MouseEvent named pointerdown carries the keys.
    fireEvent(block("Later."), new MouseEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, ctrlKey: true }));
    fireEvent(block("Later."), new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
    expect(block("Later.").hasAttribute("data-ticked")).toBe(true);
    press("Escape");
    fireEvent.click(row("Early."));
    fireEvent(block("There."), new MouseEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, shiftKey: true }));
    expect(screen.getByRole("button", { name: "Remove 3 lines" })).toBeTruthy();
  });
});

describe("Copy and paste of lines (DUB-53)", () => {
  it("keeps the gaps, finds characters by name, and stays inside the video", () => {
    const copied = copyLines(SCRIPT, ["b", "a"]);
    expect(copied.map((l) => [l.character, l.startMs, l.text])).toEqual([["Vela", 2_000, "Early."], ["Vela", 5_000, "Later."]]);
    const into: Script = { characters: [{ id: "z", name: "VELA", colour: "#000000" }], lines: [] };
    const [s, made] = pasteLines(into, copied, 10_000, 33_000)!;
    expect(made.map((l) => [l.character, l.startMs, l.endMs])).toEqual([["z", 10_000, 11_000], ["z", 13_000, 14_000]]);
    expect(s.lines).toHaveLength(2);
    // Too near the end: pulled back so the last one ends with the video.
    const [, late] = pasteLines(into, copied, 32_000, 33_000)!;
    expect(late.map((l) => [l.startMs, l.endMs])).toEqual([[29_000, 30_000], [32_000, 33_000]]);
    // Nobody by that name: Unassigned.
    const [, none] = pasteLines({ characters: [], lines: [] }, copied, 0, 33_000)!;
    expect(none.every((l) => l.character === null)).toBe(true);
    expect(pasteLines(into, [], 0, 33_000)).toBeNull();
  });
});
