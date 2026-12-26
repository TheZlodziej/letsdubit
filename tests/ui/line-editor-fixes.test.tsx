// DUB-126: ten problems of the line editor from the tests of 24 December. docs/tasks/line-editor-fixes/design.md.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { afterCuts } from "../../client/ui/src/features/editor/cuts";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { choose } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }, { id: "q", name: "Quill", colour: "#E6579F" }],
  lines: [
    { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "One." },
    { id: "2", character: "b", startMs: 4_000, endMs: 6_000, text: "Two." },
    { id: "3", character: "v", startMs: 8_000, endMs: 9_000, text: "Three." },
    { id: "4", character: "b", startMs: 30_000, endMs: 32_000, text: "Four." },
  ],
};

async function editor() {
  const d = desktop();
  d.projects.rows = [{ ...PILOT }];
  d.projects.scripts.p = structuredClone(SCRIPT);
  d.projects.voices.p = [{ line: "1", character: "v", fromMs: 2_000, toMs: 3_000, url: "asset://localhost/p/original/1.wav", wave: new Uint8Array(50).fill(200) }];
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(document.querySelector(".tl-block")).toBeTruthy());
  return d;
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const row = (id: string) => document.querySelector(`.ed-lines [data-line="${id}"]`) as HTMLElement;
const texts = () => [...document.querySelectorAll(".ed-lines [data-line]")].map((r) => r.lastElementChild!.textContent);
const said = () => [...document.querySelectorAll(".ed-lines [data-line] .who")].map((r) => r.textContent);
const block = (text: string) => screen.getByRole("button", { name: new RegExp(`^Line at .*: ${text}`) });
const tick = (...n: number[]) => n.forEach((i) => fireEvent.click(screen.getByLabelText(`Tick line ${i}`)));
const menu = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
const character = () => screen.getByRole("combobox", { name: "Character" });
const ctrlS = (el: Element) => fireEvent.keyDown(el, { key: "s", ctrlKey: true });
const time = () => document.querySelector("[data-time]")!.textContent;
const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("160: Remove line in the timeline's menu", () => {
  it("removes the line clicked, not the ticked ones, and they stay ticked", async () => {
    await editor();
    tick(3, 4);
    fireEvent.contextMenu(block("Two."));
    menu("Remove line");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(texts()).toEqual(["One.", "Three.", "Four."]);
    expect(row("3").hasAttribute("data-ticked") && row("4").hasAttribute("data-ticked")).toBe(true);
  });

  it("on one of the ticked lines it's Remove selected, as in the list, and asks", async () => {
    await editor();
    tick(3, 4);
    fireEvent.contextMenu(block("Four."));
    expect(screen.queryByRole("menuitem", { name: "Remove line" })).toBeNull();
    menu("Remove selected");
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Remove 2 lines?" })).getByRole("button", { name: "Remove lines" }));
    expect(texts()).toEqual(["One.", "Two."]);
  });
});

describe("86: Character with several lines ticked", () => {
  it("changes all the ticked lines and no other, in one step", async () => {
    await editor();
    fireEvent.click(row("1"));
    tick(2, 3, 4);
    await choose(character, "q");
    expect(said()).toEqual(["Vela", "Quill", "Quill", "Quill"]);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(said()).toEqual(["Vela", "Bolt", "Vela", "Bolt"]);
  });

  it("shows the ticked lines' character, and nothing when they differ, so any can be picked", async () => {
    await editor();
    fireEvent.click(row("1"));
    tick(2, 4);
    expect(character().textContent).toBe("Bolt");
    tick(4, 1);
    expect(character().textContent).toBe("");
    await choose(character, "v");
    expect(said()).toEqual(["Vela", "Vela", "Vela", "Bolt"]);
  });

  it("with one line ticked it's still the selected line's", async () => {
    await editor();
    fireEvent.click(row("1"));
    tick(2);
    await choose(character, "q");
    expect(said()).toEqual(["Quill", "Bolt", "Vela", "Bolt"]);
  });
});

describe("168: Ctrl+S while something is being typed", () => {
  it("saves the time being typed, and the cursor stays in the field", async () => {
    const d = await editor();
    fireEvent.click(row("2"));
    const out = screen.getByLabelText("End") as HTMLInputElement;
    act(() => out.focus());
    fireEvent.change(out, { target: { value: "0:07.0" } });
    ctrlS(out);
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].lines[1]).toMatchObject({ id: "2", startMs: 4_000, endMs: 7_000 });
    expect(document.activeElement).toBe(out);
    expect(await screen.findByText("Successfully saved.")).toBeTruthy();
  });

  it("saves the character's name being typed", async () => {
    const d = await editor();
    fireEvent.click(screen.getByRole("button", { name: "Rename Vela" }));
    const name = screen.getByLabelText("Character name");
    fireEvent.change(name, { target: { value: "Vera" } });
    ctrlS(name);
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].characters[0].name).toBe("Vera");
  });
});

describe("89: a line just added", () => {
  const text = () => document.getElementById("ln-text");
  it("has the cursor in Text after Add line", async () => {
    await editor();
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect((text() as HTMLTextAreaElement).value).toBe("");
    expect(document.activeElement).toBe(text());
  });

  it("the same after Add line here and a double-click on the timeline", async () => {
    await editor();
    const track = document.querySelector('[data-lane="Quill"] [data-track]')!;
    fireEvent.contextMenu(track);
    menu("Add line here for Quill");
    await waitFor(() => expect(document.activeElement).toBe(text()));
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.doubleClick(track);
    expect(document.activeElement).toBe(text());
  });

  it("picking a line doesn't move the cursor there", async () => {
    await editor();
    fireEvent.click(row("2"));
    expect(document.activeElement).not.toBe(text());
  });
});

describe("Deleting a part of the video", () => {
  const cut = (from: number, to: number) => {
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    for (const [type, s] of [["pointerdown", from], ["pointermove", to], ["pointerup", to]] as const) fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    fireEvent.keyDown(document.body, { key: "Delete" });
  };

  // The same cases as `a_line_with_a_cut_inside_it_ends_at_the_cut` in client/core/src/clip.rs.
  it("164: the question's rule is the core's: a line ends at the cut, or keeps what's after it when under 0.2 s is before", () => {
    expect(afterCuts(5_000, 7_000, [[5_400, 6_600]])).toEqual([5_000, 5_400]);
    expect(afterCuts(5_000, 7_000, [[5_100, 6_100]])).toEqual([6_100, 7_000]);
    expect(afterCuts(5_000, 7_000, [[5_100, 6_900]])).toBeNull();
  });

  it("165: once it's saved, the playhead is at the same moment and the new video goes there", async () => {
    const d = await editor();
    cut(10, 20);
    fireEvent.click(row("4"));
    expect(time()).toBe("0:30.0");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
    await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
    act(() => { d.projects.update("p", { state: "ready", percent: null, lengthMs: 50_000, clip: { sourceMs: 60_000, parts: [[0, 10_000], [20_000, 60_000]] } } as Partial<Project>); });
    await waitFor(() => expect(video().getAttribute("src")).toContain("v=1"));
    expect(time()).toBe("0:20.0");
    // The new video starts at 0; Windows' web view says so, a Mac's doesn't.
    video().currentTime = 0;
    fireEvent.timeUpdate(video());
    expect(time()).toBe("0:20.0");
    fireEvent.loadedMetadata(video());
    expect(video().currentTime).toBe(20);
    // From here on the playhead follows the video again.
    video().currentTime = 21;
    fireEvent.timeUpdate(video());
    expect(time()).toBe("0:21.0");
  });
});

describe("What the screen shows after a change", () => {
  it("95: a changed character colour draws their voice on the timeline again", async () => {
    const drawn: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      const colour = (this.parentElement as HTMLElement).style.color;
      return { scale() {}, clearRect() { drawn.push(colour); }, fillRect() {} } as unknown as CanvasRenderingContext2D;
    } as never);
    await editor();
    await waitFor(() => expect(drawn).toContain("rgb(139, 92, 246)"));
    fireEvent.change(screen.getByLabelText("Colour of Vela"), { target: { value: "#ff0000" } });
    expect(drawn).toContain("rgb(255, 0, 0)");
  });

  it("91: the message after Merge has the number the merged line has now", async () => {
    await editor();
    fireEvent.click(row("3"));
    tick(1, 2, 3);
    fireEvent.click(screen.getByRole("button", { name: "Merge 3" }));
    expect(texts()).toEqual(["One. Two. Three.", "Four."]);
    expect(screen.getByText("Merged 3 lines into line 1.")).toBeTruthy();
  });
});

describe("Layout", () => {
  it("92: the selected line's form keeps the height of all its fields (242 px) under the video, which keeps 120 px in a low window", async () => {
    await editor();
    // (jsdom writes the max() its own way.)
    expect((document.querySelector(".stage-box") as HTMLElement).getAttribute("style")).toMatch(/max\(.*120px.*- 243px/);
  });

  it("93: in a narrow panel the other columns of the lines table give way to Text", async () => {
    await editor();
    const head = document.querySelectorAll(".editor-lines .th")[1];
    // The head and the rows take their columns from the stylesheet, so they change together.
    for (const el of [head, row("1")]) {
      expect(el.className).toContain("ed-line-cols");
      expect((el as HTMLElement).style.gridTemplateColumns).toBe("");
      expect(el.querySelectorAll(".ed-in")).toHaveLength(1);
    }
    // What's left for Text in the narrowest panel (263 px, a 960 px window) beside a 15 px scrollbar: about 15 letters.
    const [, tracks, gap, right] = css.match(/@container \(max-width:380px\)\{\.editor \.ed-line-cols\{grid-template-columns:([\dpx ]+) minmax\(0,1fr\);column-gap:(\d+)px;padding-right:(\d+)px\}\.ed-line-cols>\.ed-in\{display:none\}\}/)!;
    const widths = tracks.split(" ").map(parseFloat);
    expect(263 - 15 - 16 - Number(right) - widths.reduce((a, b) => a + b, 0) - Number(gap) * widths.length).toBeGreaterThanOrEqual(100);
  });
});
