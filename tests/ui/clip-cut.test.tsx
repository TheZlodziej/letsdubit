// DUB-17: keep only parts of the video, at import and later in the line editor.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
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
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose video" }));
    // Typed once the video has been looked at (Replace works again).
    await waitFor(() => expect((within(dialog).getByRole("button", { name: "Replace" }) as HTMLButtonElement).disabled).toBe(false));
    typeTime(within(dialog).getByLabelText("From"), "130");
    typeTime(within(dialog).getByLabelText("To"), "1000");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.parts).toEqual([{ fromMs: 90_000, toMs: 600_000 }]));
  });

  it("a file imported whole passes no part", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose video" }));
    await within(dialog).findByRole("button", { name: "Replace" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.parts).toEqual([undefined]));
  });

  it("\"change start/end of the clip in lines editor\" and \"cut it at random parts\": Clip keeps the parts picked, then the row makes the new copy", async () => {
    const d = desktop();
    const p: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
    d.projects.rows = [p];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    fireEvent.click(screen.getByRole("button", { name: "Clip" }));
    const dialog = screen.getByRole("dialog", { name: "Parts of the video to keep" });
    const from1 = within(dialog).getByLabelText("Part 1 from") as HTMLInputElement;
    expect([from1.value, from1.placeholder]).toEqual(["", "0:00"]);
    expect((within(dialog).getByLabelText("Part 1 to") as HTMLInputElement).value).toBe("1:00");
    expect((within(dialog).getByRole("button", { name: "Remove part 1" }) as HTMLButtonElement).disabled).toBe(true);
    // Keep 0:05 to 0:20 and 0:40 to the end.
    typeTime(within(dialog).getByLabelText("Part 1 from"), "5");
    typeTime(within(dialog).getByLabelText("Part 1 to"), "20");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    typeTime(within(dialog).getByLabelText("Part 2 to"), "100");
    typeTime(within(dialog).getByLabelText("Part 2 from"), "40");
    expect(dialog.querySelector("[data-plays]")!.textContent).toBe("Plays for 0:35 of 1:00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep these parts" }));
    await waitFor(() => expect(d.projects.recuts).toEqual([{ id: "p", parts: [[5_000, 20_000], [40_000, 60_000]] }]));
    // The editor stays open while the new copy is made (Jakub, 15 Dec evening: "cut in place instead of leaving the editor").
    await waitFor(() => expect(screen.getByText("Making the video without the cut parts")).toBeTruthy());
    expect(screen.getByLabelText("Pilot video")).toBeTruthy();
  });

  it("a cut project opens Clip with its parts, in the whole video's time", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 35_000, editedMs: Date.now(), state: "ready", percent: null, clip: { sourceMs: 60_000, parts: [[5_000, 20_000], [40_000, 60_000]] } }];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    fireEvent.click(screen.getByRole("button", { name: "Clip" }));
    const dialog = screen.getByRole("dialog", { name: "Parts of the video to keep" });
    expect(["Part 1 from", "Part 1 to", "Part 2 from", "Part 2 to"].map((l) => (within(dialog).getByLabelText(l) as HTMLInputElement).value)).toEqual(["0:05", "0:20", "0:40", "1:00"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove part 1" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep these parts" }));
    await waitFor(() => expect(d.projects.recuts[0].parts).toEqual([[40_000, 60_000]]));
  });

  it("Clip waits for unsaved changes", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null }];
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Add character" }));
    expect((screen.getByRole("button", { name: "Clip" }) as HTMLButtonElement).disabled).toBe(true);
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
    expect((within(tl).getByRole("button", { name: "Cut out" }) as HTMLButtonElement).disabled).toBe(true);
    drag(10, 20);
    fireEvent.click(within(tl).getByRole("button", { name: "Cut out 0:10.0–0:20.0" }));
    expect(tl.querySelectorAll("[data-cut]")).toHaveLength(1);
    // A second part, cut with the Delete key.
    drag(40, 50);
    fireEvent.keyDown(document.body, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cut and save" }));
    await waitFor(() => expect(d.projects.recuts).toEqual([{ id: "p", parts: [[0, 10_000], [20_000, 40_000], [50_000, 60_000]] }]));
  });

  it("right-click on Original cuts from the start or to the end, and a marked part can be kept again", async () => {
    const d = await editor(pilot);
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    fireEvent.contextMenu(o, { clientX: 5 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Cut from the start to here" }));
    fireEvent.contextMenu(o, { clientX: 55 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Cut from here to the end" }));
    fireEvent.contextMenu(o, { clientX: 2 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Bring this part back" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cut and save" }));
    await waitFor(() => expect(d.projects.recuts[0].parts).toEqual([[0, 55_000]]));
  });

  it("a cut in an already cut video is taken out of the right part of the whole video", () => {
    // Plays 5-20 s then 40-60 s of the whole video; cutting 10-20 s of playback takes 15-20 and 40-45.
    expect(partsWithout([[5_000, 20_000], [40_000, 60_000]], [[10_000, 20_000]])).toEqual([[5_000, 15_000], [45_000, 60_000]]);
    expect(partsWithout([[0, 10_000]], [[0, 9_500]])).toEqual([]);
  });

  it("the stylesheet marks cut parts in red and the picked part in blue", () => {
    const css = (globalThis as { __css?: string }).__css ?? require("node:fs").readFileSync(require("node:path").resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.tl-cut\{[^}]*var\(--rec\)/);
    expect(css).toMatch(/\.tl-range\{[^}]*var\(--primary\)/);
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
    fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: /^Cut out / }));
  };
  const rows = () => within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option");

  it("\"the apply cuts should not exist … it should apply it when saving the video (additional prompt that it is irreversable)\", in place", async () => {
    const d = await editor(pilot, SCRIPT);
    drag(10, 20);
    expect(screen.queryByRole("button", { name: /^Apply/ })).toBeNull();
    expect(document.querySelector(".footer-status [role=status]")!.textContent).toContain("Not saved");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const ask = screen.getByRole("alertdialog", { name: "Cut this part out of the video?" });
    expect(ask.textContent).toContain("This can't be undone.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(d.projects.recuts).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cut and save" }));
    await waitFor(() => expect(d.projects.recuts).toEqual([{ id: "p", parts: [[0, 10_000], [20_000, 60_000]] }]));
    // Still in the editor, covered while the new video is made, then it loads again.
    expect(await screen.findByText("Making the video without the cut parts")).toBeTruthy();
    d.projects.scripts.p = { ...SCRIPT, lines: [{ ...SCRIPT.lines[1], startMs: 10_000, endMs: 15_000 }, { ...SCRIPT.lines[2], startMs: 20_000, endMs: 22_000 }] };
    act(() => { d.projects.update("p", { state: "ready", percent: null, lengthMs: 50_000 }); });
    await waitFor(() => expect(screen.queryByText("Making the video without the cut parts")).toBeNull());
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByLabelText("Pilot video").getAttribute("src")).toContain("v=1");
    expect(screen.getByText("Saved; the cut parts are gone")).toBeTruthy();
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
    expect(ask.querySelector("[data-gone]")!.textContent).toBe("Line 1 is in a cut part and will be removed.");
    expect(ask.querySelector("[data-short]")!.textContent).toBe("Line 2 crosses a cut and will be shortened.");
    expect(afterCuts(11_000, 13_000, [[10_000, 20_000]])).toBeNull();
    expect(afterCuts(5_000, 25_000, [[10_000, 20_000]])).toEqual([5_000, 10_000]);
    expect(afterCuts(18_000, 25_000, [[10_000, 20_000]])).toEqual([20_000, 25_000]);
  });

  it("the stylesheet shows lines in a cut part in red and a shortened line's In in amber", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.ed-row\[data-cut=gone\]\{[^}]*var\(--rec-bg\)[^}]*line-through/);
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
    fireEvent.click(within(tl).getByRole("button", { name: "Bring back 0:10.0–0:20.0" }));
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
    expect(css).toMatch(/\.tl-cut\[data-picked\]\{[^}]*var\(--rec\)/);
  });
});
