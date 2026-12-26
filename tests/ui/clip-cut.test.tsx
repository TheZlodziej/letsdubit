// DUB-17: keep only parts of the video, at import and later in the line editor.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { create } from "./fakes/create";
import { afterCuts, partsWithout } from "../../client/ui/src/features/editor/cuts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "@testing-library/react";
import type { Script } from "../../client/ui/src/ports";

function typeTime(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
}

describe("Keep only parts of the video (DUB-17)", () => {
  it("\"you should be able to select start/end time when importing video from a file\"", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(within(dialog).queryByLabelText("From")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    // Typed once the video has been looked at (Replace works again).
    await waitFor(() => expect((within(dialog).getByRole("button", { name: "Change video" }) as HTMLButtonElement).disabled).toBe(false));
    typeTime(within(dialog).getByLabelText("From"), "130");
    typeTime(within(dialog).getByLabelText("To"), "1000");
    await create(dialog);
    await waitFor(() => expect(d.projects.parts).toEqual([{ fromMs: 90_000, toMs: 600_000 }]));
  });

  it("a file imported whole passes no part", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByRole("button", { name: "Change video" });
    await create(dialog);
    await waitFor(() => expect(d.projects.parts).toEqual([undefined]));
  });

});

async function editor(p: Project, script?: Script) {
  const d = desktop();
  d.projects.rows = [p];
  if (script) d.projects.scripts[p.id] = script;
  render(<App platform={d.platform} />);
  const name = await screen.findByText(p.name, { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: `Edit ${p.name}` }));
  await screen.findByLabelText(`${p.name} video`);
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
  return d;
}

describe("Cutting on the timeline (Jakub, 15 Dec evening)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
  // 40 px a second at the default zoom; the Original track starts at x 0 in jsdom.
  const drag = (from: number, to: number) => {
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    // jsdom has no PointerEvent: mouse events of the pointer types carry clientX.
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", from * 40);
    ev("pointermove", to * 40);
    ev("pointerup", to * 40);
  };

  it("\"just add cutting option on the timeline (and let me remove parts of the video)\": drag on Original, Cut out, Save", async () => {
    const d = await editor(pilot);
    const tl = screen.getByRole("region", { name: "Timeline" });
    expect((within(tl).getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
    drag(10, 20);
    fireEvent.click(within(tl).getByRole("button", { name: "Delete 0:10.0–0:20.0" }));
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(1);
    // A second part, cut with the Delete key.
    drag(40, 50);
    fireEvent.keyDown(document.body, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts).toEqual([{ id: "p", parts: [[0, 10_000], [20_000, 40_000], [50_000, 60_000]] }]));
  });

  it("right-click on Original cuts from the start or to the end, and a marked part can be kept again", async () => {
    const d = await editor(pilot);
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    fireEvent.contextMenu(o, { clientX: 5 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from the start to here" }));
    fireEvent.contextMenu(o, { clientX: 55 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from here to the end" }));
    fireEvent.contextMenu(o, { clientX: 2 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Undo delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts[0].parts).toEqual([[0, 55_000]]));
  });

  it("a cut in an already cut video is taken out of the right part of the whole video", () => {
    // Plays 5-20 s then 40-60 s of the whole video; cutting 10-20 s of playback takes 15-20 and 40-45.
    expect(partsWithout([[5_000, 20_000], [40_000, 60_000]], [[10_000, 20_000]])).toEqual([[5_000, 15_000], [45_000, 60_000]]);
    expect(partsWithout([[0, 10_000]], [[0, 9_500]])).toEqual([]);
  });

  it("the stylesheet marks cut parts in red and the picked part in blue", () => {
    const css = (globalThis as { __css?: string }).__css ?? require("node:fs").readFileSync(require("node:path").resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-cut\{[^}]*var\(--err\)/);
    expect(css).toMatch(/\.tl-range\{[^}]*var\(--accent\)/);
  });
});

describe("Cutting, round 2 (Jakub, 15 Dec evening)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
  const SCRIPT: Script = {
    characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
    lines: [
      { id: "a", character: "v", startMs: 11_000, endMs: 13_000, text: "Inside the cut." },
      { id: "b", character: "v", startMs: 18_000, endMs: 25_000, text: "Across the end of the cut." },
      { id: "c", character: "v", startMs: 30_000, endMs: 32_000, text: "Untouched." },
    ],
  };
  const original = () => {
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    return o;
  };
  const drag = (from: number, to: number) => {
    const o = original();
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", from * 40);
    ev("pointermove", to * 40);
    ev("pointerup", to * 40);
    fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: /^Delete \d/ }));
  };
  const rows = () => within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option");

  it("\"the apply cuts should not exist … it should apply it when saving the video (additional prompt that it is irreversable)\", in place", async () => {
    const d = await editor(pilot, SCRIPT);
    const before = (await screen.findByLabelText("Pilot video")).getAttribute("src");
    drag(10, 20);
    expect(screen.queryByRole("button", { name: /^Apply/ })).toBeNull();
    expect(document.querySelector(".footer-status")!.textContent).toContain("Not saved");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const ask = screen.getByRole("alertdialog", { name: "Delete this part of the video?" });
    expect(ask.textContent).toContain("This can't be undone.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(d.projects.recuts).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts).toEqual([{ id: "p", parts: [[0, 10_000], [20_000, 60_000]] }]));
    // Still in the editor, covered while the new video is made, then it loads again.
    expect(await screen.findByText("Making the video without the cut parts")).toBeTruthy();
    // Looks like the other progress dialogs, the percent beside the bar and no spinner (Jakub, 21 Dec 01:05).
    const busy = screen.getByRole("dialog", { name: "Making the video without the cut parts" });
    expect(busy.className).toBe("dialog");
    expect(busy.querySelector(".spin-dot")).toBeNull();
    expect(busy.querySelector("[data-percent]")!.className).toBe("mono");
    expect(within(busy).getByRole("progressbar", { name: "Making the video without the cut parts" })).toBeTruthy();
    d.projects.scripts.p = { ...SCRIPT, lines: [{ ...SCRIPT.lines[1], startMs: 10_000, endMs: 15_000 }, { ...SCRIPT.lines[2], startMs: 20_000, endMs: 22_000 }] };
    act(() => { d.projects.update("p", { state: "ready", percent: null, lengthMs: 50_000 }); });
    await waitFor(() => expect(screen.queryByText("Making the video without the cut parts")).toBeNull());
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByLabelText("Pilot video").getAttribute("src")).not.toBe(before);
    expect(screen.getByText("Successfully saved, and the marked parts are deleted.")).toBeTruthy();
  });

  it("\"when you cut a part of video that contains lines … mark them red in the list … their ending/begining should change … when saving it has to prompt you about it\"", async () => {
    await editor(pilot, SCRIPT);
    drag(10, 20);
    const [a, b, c] = rows();
    expect(a.getAttribute("data-cut")).toBe("gone");
    expect(b.getAttribute("data-cut")).toBe("short");
    expect(b.querySelector(".ed-in")!.textContent).toBe("0:20.0");
    expect(c.getAttribute("data-cut")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const ask = screen.getByRole("alertdialog");
    // Shown as a list since 16 Dec ("current one would look bad for many lines").
    expect([...ask.querySelectorAll("[data-hit=gone] .hit-n")].map((n) => n.textContent)).toEqual(["1"]);
    expect([...ask.querySelectorAll("[data-hit=short] .hit-n")].map((n) => n.textContent)).toEqual(["2"]);
    // The times it has in the saved video, the 10 s cut taken out (B3).
    expect(ask.querySelector("[data-hit=short] .hit-to")!.textContent).toBe("0:10.0–0:15.0");
    expect(afterCuts(11_000, 13_000, [[10_000, 20_000]])).toBeNull();
    expect(afterCuts(5_000, 25_000, [[10_000, 20_000]])).toEqual([5_000, 10_000]);
    expect(afterCuts(18_000, 25_000, [[10_000, 20_000]])).toEqual([20_000, 25_000]);
  });

  it("the stylesheet shows lines in a cut part in red and a shortened line's In in amber", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.ed-row\[data-cut=gone\]\{[^}]*var\(--err-bg\)[^}]*line-through/);
    expect(css).toMatch(/\.ed-row\[data-cut=short\] \.ed-in\{[^}]*var\(--warn\)/);
  });

  it("\"the part of video thats marked cut should be skipped in the preview\"", async () => {
    await editor(pilot, SCRIPT);
    drag(10, 20);
    const v = screen.getByLabelText("Pilot video") as HTMLVideoElement;
    v.currentTime = 12;
    act(() => { v.dispatchEvent(new Event("play")); });
    await waitFor(() => expect(v.currentTime).toBe(20));
  });
});

describe("Bringing a cut back (Jakub, 15 Dec night)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
  it("\"I want to be able to select the cut out part and remove it\": click it, then Bring back or Delete", async () => {
    const d = await editor(pilot);
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    const mark = (a: number, b: number) => { ev("pointerdown", a); ev("pointermove", b); ev("pointerup", b); fireEvent.keyDown(document.body, { key: "Delete" }); };
    mark(10, 20);
    mark(40, 50);
    const tl = screen.getByRole("region", { name: "Timeline" });
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(2);
    // Click inside the first one: it's picked (not a new part), and its button brings it back.
    ev("pointerdown", 15); ev("pointerup", 15);
    expect(tl.querySelector("[data-cut='0']")!.hasAttribute("data-picked")).toBe(true);
    fireEvent.click(within(tl).getByRole("button", { name: "Undo delete 0:10.0–0:20.0" }));
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(1);
    // The other one, with the Delete key.
    ev("pointerdown", 45); ev("pointerup", 45);
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(0);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect(d.projects.recuts).toEqual([]);
  });

  it("the stylesheet makes a picked cut stand out", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-cut\[data-picked\]\{[^}]*2px var\(--err\)/);
  });
});

describe("Undo delete, and clicks on a removed part (Jakub, 16 Dec)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
  const rect = (el: Element) => { (el as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} }); };

  it("\"bring back this part should have undo incon (you may even call it Undo delete)\" and \"the playhead shouldnt change position when clicking on deleted area\"", async () => {
    await editor(pilot);
    const tl = screen.getByRole("region", { name: "Timeline" });
    const o = tl.querySelector("[data-original]") as HTMLElement;
    for (const el of tl.querySelectorAll("[data-original], [data-track], [data-ruler]")) rect(el);
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", 10); ev("pointermove", 20); ev("pointerup", 20);
    fireEvent.keyDown(document.body, { key: "Delete" });
    // Put the playhead at 0:30, outside the removed part.
    fireEvent.click(tl.querySelector("[data-ruler]")!, { clientX: 30 * 40 });
    const head = () => (tl.querySelector("[data-playhead]") as HTMLElement).style.left;
    const at = head();
    // Clicks inside the removed part, on a track, the ruler and the Original track, leave it there.
    fireEvent.click(tl.querySelector("[data-track]")!, { clientX: 15 * 40 });
    fireEvent.click(tl.querySelector("[data-ruler]")!, { clientX: 15 * 40 });
    ev("pointerdown", 15); ev("pointerup", 15);
    expect(head()).toBe(at);
    // Outside it, a click still moves it.
    fireEvent.click(tl.querySelector("[data-track]")!, { clientX: 40 * 40 });
    expect(head()).not.toBe(at);
    // The menu inside it: Undo delete, with the undo icon.
    fireEvent.contextMenu(o, { clientX: 15 * 40 });
    const item = screen.getByRole("menuitem", { name: "Undo delete" });
    expect(item.querySelector("svg")!.getAttribute("data-icon")).toBe("undo");
    expect(within(tl).getByRole("button", { name: "Undo delete 0:10.0–0:20.0" }).querySelector("svg")!.getAttribute("data-icon")).toBe("undo");
  });
});

describe("Delete, not cut (Jakub, 16 Dec)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };

  it("\"Instead of cut call it Delete and do 3 different icons\" (middle, from the start, from the end), and \"When selected an area, there shouldnt be an option to move playhead there\"", async () => {
    await editor(pilot);
    const tl = screen.getByRole("region", { name: "Timeline" });
    const o = tl.querySelector("[data-original]") as HTMLElement;
    for (const el of tl.querySelectorAll("[data-original], [data-track]")) (el as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", 10); ev("pointermove", 20); ev("pointerup", 20);
    fireEvent.contextMenu(o, { clientX: 15 * 40 });
    const menu = screen.getByRole("menu");
    // Inside the part, only the part's own (DUB-88); outside it, the other two.
    expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Delete 0:10.0 to 0:20.0"]);
    expect(menu.textContent).not.toMatch(/\bcut\b/i);
    const middle = menu.querySelector("svg")!.innerHTML;
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.contextMenu(o, { clientX: 40 * 40 });
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((m) => m.textContent)).toEqual(["Delete from the start to here", "Delete from here to the end"]);
    // Three different icons.
    expect(new Set([middle, ...items.map((m) => m.querySelector("svg")!.innerHTML)]).size).toBe(3);
    fireEvent.keyDown(window, { key: "Escape" });
    // The same on a character's track inside the picked part.
    fireEvent.contextMenu(tl.querySelector("[data-track]")!, { clientX: 15 * 40 });
    expect(screen.queryByRole("menuitem", { name: "Move playhead here" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Delete 0:10.0 to 0:20.0" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(within(tl).getByRole("button", { name: "Delete 0:10.0–0:20.0" })).toBeTruthy();
  });
});

describe("The Delete and save dialog with many lines (Jakub, 16 Dec morning)", () => {
  const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
  const many: Script = {
    characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
    lines: Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, character: "v", startMs: 1_000 + i * 1_000, endMs: 1_500 + i * 1_000, text: `Line number ${i + 1}` })),
  };

  it("\"update the UI/UX of how the dialog that shows deleted lines when cutting video looks like. current one would look bad for many lines\"", async () => {
    await editor(pilot, many);
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", 0); ev("pointermove", 31.2); ev("pointerup", 31.2);
    fireEvent.keyDown(document.body, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const ask = screen.getByRole("alertdialog");
    expect(ask.classList.contains("dialog-wide")).toBe(true);
    expect(ask.textContent).toContain("This can't be undone. 30 lines change:");
    // One row a line, in a list with a heading for each kind, not a long sentence of numbers.
    const list = within(ask).getByRole("list", { name: "Lines that change" });
    expect(list.querySelectorAll("[data-hit]")).toHaveLength(30);
    expect(within(list).getByRole("heading", { name: /^Removed \(\d+\)$/ })).toBeTruthy();
    expect(list.querySelector("[data-hit] .hit-who")!.textContent).toBe("Vela");
    // The character as a chip with its square (Jakub, 17 Dec 12:40: any dialog that mentions a character).
    expect(list.querySelector("[data-hit] .hit-who .role-tag .menu-swatch")).toBeTruthy();
    expect(list.querySelector("[data-hit] .hit-text")!.textContent).toBe("Line number 1");
    expect(ask.textContent).not.toMatch(/Lines \d+, \d+/);
  });

  it("the stylesheet makes the list scroll with sticky headings and one-line rows", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.hits\{[^}]*max-height:[^}]*overflow-y:auto/);
    expect(css).toMatch(/\.hit-h\{[^}]*position:sticky/);
    expect(css).toMatch(/\.hit-who,\.hit-text\{[^}]*text-overflow:ellipsis[^}]*white-space:nowrap/);
  });
});
