// DUB-84: clear ends on the timeline's lines, and picking a part of the video on every track.
// docs/tasks/timeline-edges-selection/design.md.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 2_000, endMs: 3_000, text: "Early." }],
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
  return tl;
}
const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const track = (name: string) => document.querySelector(`[data-lane="${name}"] [data-track]`) as HTMLElement;
// 40 px a second. jsdom has no PointerEvent: mouse events of the pointer types carry clientX.
const ev = (type: string, s: number, el: Element, button = 0) => fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: s * 40, button, buttons: type === "pointerup" ? 0 : 1 }));
/** Press, drag, let go, and the click the browser sends after it. */
const drag = (a: number, b: number, el: Element) => { ev("pointerdown", a, el); ev("pointermove", b, el); ev("pointerup", b, el); ev("click", b, el); };
const head = () => parseFloat((document.querySelector("[data-playhead]") as HTMLElement).style.left);

describe("\"selecting part of track (for deletion for example) should work on every line\" (Jakub, 22 Dec)", () => {
  it.each(["Vela", "Unassigned"])("dragging across %s's track picks a part, and Delete deletes it", async (name) => {
    const tl = await editor();
    drag(10, 20, track(name));
    expect(within(tl).getByRole("button", { name: "Delete 0:10.0–0:20.0" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(1);
    expect(tl.querySelectorAll(".tl-block")).toHaveLength(1);
  });

  it("the click that ends the drag leaves the playhead at the part's start, as on Original; a plain click moves it", async () => {
    await editor();
    drag(10, 20, track("Vela"));
    const after = head();
    drag(10, 20, document.querySelector("[data-original]")!);
    expect(after).toBe(head());
    drag(15, 15, track("Vela"));
    expect(head()).toBe(after + 5 * 40);
  });

  it("pressing a deleted part on a character's track picks it, for Undo delete", async () => {
    const tl = await editor();
    drag(10, 20, track("Vela"));
    fireEvent.keyDown(document.body, { key: "Delete" });
    drag(15, 15, track("Unassigned"));
    fireEvent.click(within(tl).getByRole("button", { name: /^Undo delete/ }));
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(0);
  });

  it("dragging a line moves the line and picks nothing; the right button picks nothing", async () => {
    const tl = await editor();
    const block = tl.querySelector(".tl-block")!;
    ev("pointerdown", 2.5, block); ev("pointermove", 6, block); ev("pointerup", 6, block);
    ev("pointerdown", 10, track("Vela"), 2); ev("pointermove", 20, track("Vela"), 2); ev("pointerup", 20, track("Vela"), 2);
    expect(tl.querySelector("[data-range]")).toBeNull();
  });

  it("dragging over lines doesn't highlight their text (stylesheet rule)", () => {
    expect(css).toMatch(/\n\.tl-scroll\{[^}]*;user-select:none/);
  });
});

describe("\"the voice lines should also have clear ending to know what to drag for\" (Jakub, 22 Dec)", () => {
  it("a bar in the character's colour at both ends, with the ↔ pointer (stylesheet rule)", () => {
    const bar = css.match(/\.tl-block::before,\.tl-block::after\{([^}]*)\}/)![1];
    expect(bar).toMatch(/content:""/);
    expect(bar).toMatch(/var\(--c\)/);
    expect(bar).toMatch(/cursor:ew-resize/);
    // With the block's 1px border, the 6 px (or a third of a short line) that drags an end.
    expect(bar).toMatch(/width:min\(5px,33%\)/);
    expect(css).toMatch(/\.tl-block::before\{left:0/);
    expect(css).toMatch(/\.tl-block::after\{right:0/);
  });

  it("a short line is drawn as short as it is: the space around its text is inside, not the block's own", async () => {
    const tl = await editor();
    expect(css.match(/\n\.tl-block\{([^}]*)\}/)![1]).toMatch(/padding:0;/);
    expect(tl.querySelector(".tl-block > .tl-text")!.textContent).toBe("Early.");
  });
});
