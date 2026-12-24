// DUB-106: the lines editor's buttons in a small window, what the table offers, and the playhead when a line is pressed on
// the timeline. docs/tasks/lines-editor-controls/design.md.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }],
  lines: [
    { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "One." },
    { id: "2", character: "b", startMs: 4_000, endMs: 6_000, text: "Two." },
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
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const row = (id: string) => document.querySelector(`.ed-lines [data-line="${id}"]`) as HTMLElement;
const block = (text: string) => screen.getByRole("button", { name: new RegExp(`^Line at .*: ${text}`) });
const playheadAt = (s: number) => { video().currentTime = s; fireEvent.timeUpdate(video()); };
const press = (el: Element) => {
  fireEvent(el, new MouseEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, clientX: 50 }));
  fireEvent(window, new MouseEvent("pointerup", { bubbles: true }));
};
const panel = () => screen.getByRole("region", { name: "Characters and lines" });

describe("\"when the playhead is on a line and you press on it … do not switch playhead position\" (Jakub, 23 Dec)", () => {
  it("stays where it is on the line, and the line is selected", async () => {
    await editor();
    playheadAt(5);
    press(block("Two."));
    expect(row("2").getAttribute("aria-selected")).toBe("true");
    expect(video().currentTime).toBe(5);
  });

  it("\"if it is not on the line, then go to the beginning of the line\": before it, after it and at its very end", async () => {
    await editor();
    for (const s of [1, 20, 6]) {
      playheadAt(s);
      press(block("Two."));
      expect(video().currentTime).toBe(4);
    }
  });

  it("the same with Enter on a line", async () => {
    await editor();
    playheadAt(5);
    fireEvent.click(block("Two."), { detail: 0 });
    expect(video().currentTime).toBe(5);
    fireEvent.click(block("One."), { detail: 0 });
    expect(video().currentTime).toBe(2);
  });

  it("a line pressed in the table still goes to its beginning", async () => {
    await editor();
    playheadAt(5);
    fireEvent.click(row("2"));
    expect(video().currentTime).toBe(4);
  });
});

describe("\"remove duplicate and split line options from table (only table, keep it in the timeline)\" (Jakub, 23 Dec)", () => {
  it("neither the table's buttons nor its right-click menu have them; the timeline's menu does", async () => {
    await editor();
    fireEvent.click(row("2"));
    expect(within(panel()).queryByRole("button", { name: /split|duplicate/i })).toBeNull();
    const items = () => screen.getAllByRole("menuitem").map((m) => m.textContent);
    fireEvent.contextMenu(row("2"));
    expect(items().filter((t) => /split|duplicate/i.test(t!))).toEqual([]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.contextMenu(block("Two."));
    expect(items()).toEqual(expect.arrayContaining(["Duplicate line", "Split at playhead"]));
  });
});

describe("\"when the window gets too small, replace the labels with icons\" (Jakub, 23 Dec)", () => {
  it("every button over the characters and the lines has an icon, words that can go, and a name on hover", async () => {
    await editor();
    const buttons = [...panel().querySelectorAll<HTMLElement>(".ed-tools > .tb")];
    expect(buttons.map((b) => b.querySelector(".ed-t")?.textContent)).toEqual(["Merge", "Add", "Remove", "Merge", "Add", "Remove"]);
    for (const b of buttons) {
      expect(b.querySelector("svg")).toBeTruthy();
      expect(b.title).not.toBe("");
      // Nothing but the icon is left once the words go.
      expect(b.textContent).toBe(b.querySelector(".ed-t")!.textContent);
    }
  });

  it("the stylesheet hides the words by the panel's width, keeping them for screen readers", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.editor-lines\{container-type:inline-size\}/);
    expect(css).toMatch(/@container \(max-width:530px\)\{\.ed-t\{[^}]*width:1px[^}]*clip-path:inset\(50%\)\}\}/);
    expect(css).not.toMatch(/\.ed-t\{[^}]*display:none/);
  });
});
