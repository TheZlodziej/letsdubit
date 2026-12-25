// DUB-142 (Jakub, 25 Dec): "maybe this value (and others like that) should be configurable in "advanced settings" or
// something... (per project)?", "call it maximum line length (~about X sentences)", "Each setting should have (i) icon
// that explains how the setting will affect the outcome".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App } from "../../client/ui/src/App";
import type { FindHints } from "../../client/ui/src/ports";
import { create } from "./fakes/create";
import { choose } from "./fakes/select";
import { desktop } from "./fakes/platform";

afterEach(cleanup);

async function newProject() {
  const d = desktop();
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  const box = await screen.findByRole("dialog", { name: "New project" });
  fireEvent.click(within(box).getByRole("button", { name: "Select from files" }));
  await within(box).findByText("space-pirates-ep4.mkv");
  return { d, box };
}
async function regenerating(find?: FindHints) {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null, characters: 1, lines: 2, find }];
  render(<App platform={d.platform} />);
  fireEvent.contextMenu((await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr")!);
  fireEvent.click(screen.getByRole("menuitem", { name: "Regenerate" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "All" }));
  return { d, box: screen.getByRole("dialog", { name: "Regenerate the lines of Pilot" }) };
}
const top = (box: HTMLElement) => within(box).findByRole("button", { name: /^Advanced/ });
const NAMES = ["Similar voices", "Shortest speaking time", "Pause that starts a new line", "Maximum line time", "Maximum line length"];
const slider = (box: HTMLElement, name: string) => within(box).getByRole("slider", { name }) as HTMLInputElement;
const field = (box: HTMLElement, name: string) => within(box).getByRole("textbox", { name }) as HTMLInputElement;
const row = (box: HTMLElement, name: string) => within(within(box).getByRole("group", { name }));
const says = (box: HTMLElement, name: string) => slider(box, name).getAttribute("aria-valuetext");
const move = (box: HTMLElement, name: string, value: number) => fireEvent.change(slider(box, name), { target: { value: String(value) } });

describe.each([["New project", newProject], ["Regenerate", regenerating]] as const)("%s: Advanced", (_, start) => {
  it("is closed at first; open, it has every setting at its default", async () => {
    const { box } = await start();
    expect((await top(box)).getAttribute("aria-expanded")).toBe("false");
    expect(within(box).queryByRole("slider")).toBeNull();
    fireEvent.click(await top(box));
    expect(NAMES.map((n) => says(box, n))).toEqual(["55% alike", "2 s", "1 s", "20 s", "120 letters, about 3 sentences"]);
    for (const n of NAMES) expect((row(box, n).getByRole("button", { name: "Use default" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("each has an (i) that explains it, on hover and with the keyboard; Escape closes only that", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    for (const n of NAMES) {
      const info = row(box, n).getByRole("button", { name: `About ${n}` });
      fireEvent.pointerEnter(info);
      expect(screen.getByRole("tooltip").textContent!.length).toBeGreaterThan(60);
      fireEvent.pointerLeave(info);
      expect(screen.queryByRole("tooltip")).toBeNull();
    }
    const info = row(box, NAMES[0]).getByRole("button", { name: `About ${NAMES[0]}` });
    act(() => info.focus());
    expect(info.getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);
    fireEvent.keyDown(info, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(box.isConnected).toBe(true);
  });

  it("Use default puts one back, and closed it says how many are changed", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    move(box, "Maximum line time", 10_000);
    move(box, "Pause that starts a new line", 1_500);
    expect([says(box, "Maximum line time"), says(box, "Pause that starts a new line")]).toEqual(["10 s", "1.5 s"]);
    fireEvent.click(row(box, "Maximum line time").getByRole("button", { name: "Use default" }));
    expect(says(box, "Maximum line time")).toBe("20 s");
    fireEvent.click(await top(box));
    expect((await top(box)).textContent).toBe("Advanced1 changed");
  });

  // Jakub, 25 Dec: "I'd also like to be able the value (on numbers/time/labels) in the input not just the slider."
  it.each([
    ["Similar voices", "55", [["70", "70% alike"], ["5", "20% alike"], ["99%", "90% alike"], ["abc", "90% alike"], ["", "90% alike"]]],
    ["Shortest speaking time", "2", [["1.3", "1.3 s"], ["1,5", "1.5 s"], ["0", "0 s"], ["99", "10 s"]]],
    ["Pause that starts a new line", "1", [["0", "0.2 s"], ["0.75", "0.8 s"]]],
    ["Maximum line time", "20", [["33", "33 s"], ["1", "5 s"]]],
    ["Maximum line length", "120", [["130", "130 letters"], ["9999", "400 letters"]]],
  ] as const)("%s can be typed", async (name, number, cases) => {
    const { box } = await start();
    fireEvent.click(await top(box));
    const f = field(box, name);
    act(() => f.focus());
    expect(f.value).toBe(number);
    act(() => f.blur());
    for (const [typed, shown] of cases) {
      act(() => f.focus());
      fireEvent.change(f, { target: { value: typed } });
      act(() => f.blur());
      expect([typed, f.value]).toEqual([typed, shown]);
      expect(says(box, name)!.startsWith(shown)).toBe(true);
    }
  });

  it("Enter keeps what's typed without starting anything, and Escape puts it back without closing", async () => {
    const { d, box } = await start();
    fireEvent.click(await top(box));
    const f = field(box, "Maximum line time");
    act(() => f.focus());
    fireEvent.change(f, { target: { value: "30" } });
    expect(fireEvent.keyDown(f, { key: "Enter" })).toBe(false);
    expect([f.value, says(box, "Maximum line time")]).toEqual(["30", "30 s"]);
    fireEvent.change(f, { target: { value: "44" } });
    fireEvent.keyDown(f, { key: "Escape" });
    expect([f.value, says(box, "Maximum line time"), box.isConnected]).toEqual(["30", "30 s", true]);
    expect([d.projects.hints, d.projects.foundAgain]).toEqual([[], []]);
    fireEvent.keyDown(f, { key: "Escape" });
    expect(box.isConnected).toBe(false);
  });

  it("Reset all puts every one back", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    const all = within(box).getByRole("button", { name: "Reset all" }) as HTMLButtonElement;
    expect(all.disabled).toBe(true);
    for (const n of NAMES) move(box, n, 40);
    expect(all.disabled).toBe(false);
    fireEvent.click(all);
    expect(NAMES.map((n) => field(box, n).value)).toEqual(["55% alike", "2 s", "1 s", "20 s", "120 letters"]);
    expect(all.disabled).toBe(true);
  });

  it("No limit can be picked from the list, and a number typed over it", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    const f = field(box, "Maximum line length");
    await choose(row(box, "Maximum line length").getByRole("combobox"), "0");
    expect([f.value, says(box, "Maximum line length")]).toEqual(["No limit", "No limit"]);
    act(() => f.focus());
    expect(f.value).toBe("");
    act(() => f.blur());
    expect(f.value).toBe("No limit");
    act(() => f.focus());
    fireEvent.change(f, { target: { value: "90" } });
    act(() => f.blur());
    expect(f.value).toBe("90 letters");
  });

  it("what makes a person is off while the number of characters is given", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    const off = () => NAMES.map((n) => slider(box, n).disabled);
    expect(off()).toEqual([false, false, false, false, false]);
    fireEvent.change(within(box).getByLabelText("Characters"), { target: { value: "2" } });
    expect(off()).toEqual([true, true, false, false, false]);
    expect(NAMES.map((n) => field(box, n).disabled)).toEqual([true, true, false, false, false]);
    // Jakub, 25 Dec: "the (i) doesn't have to say that it's applied only when detect automatically".
    for (const n of NAMES) {
      const info = row(box, n).getByRole("button", { name: `About ${n}` });
      fireEvent.pointerEnter(info);
      expect(screen.getByRole("tooltip").textContent).not.toMatch(/Detect automatically/);
      fireEvent.pointerLeave(info);
    }
  });
});

describe("The settings", () => {
  it("Maximum line length says about how many sentences that is, up to No limit", async () => {
    const { box } = await newProject();
    fireEvent.click(await top(box));
    const at = (n: number) => { move(box, "Maximum line length", n); return says(box, "Maximum line length"); };
    expect([at(40), at(120), at(400), at(420)]).toEqual(["40 letters, about 1 sentence", "120 letters, about 3 sentences", "400 letters, about 10 sentences", "No limit"]);
  });

  it("Similar voices goes from Split more to Join more: right joins voices that are less alike", async () => {
    const { box } = await newProject();
    fireEvent.click(await top(box));
    expect(row(box, "Similar voices").getByText("Split more").nextElementSibling!.textContent).toBe("Join more");
    const s = slider(box, "Similar voices");
    move(box, "Similar voices", Number(s.max));
    expect(says(box, "Similar voices")).toBe("20% alike");
    move(box, "Similar voices", Number(s.min));
    expect(says(box, "Similar voices")).toBe("90% alike");
  });

  it("only what was changed goes with a new project", async () => {
    const { d, box } = await newProject();
    fireEvent.click(await top(box));
    move(box, "Maximum line length", 160);
    move(box, "Maximum line time", 10_000);
    move(box, "Maximum line time", 20_000);
    await create(box);
    await waitFor(() => expect(d.projects.hints).toEqual([{ characters: null, language: null, changes: { lineLetters: 160 } }]));
  });

  it("No limit goes with the project as 0, and shows again", async () => {
    const { d, box } = await regenerating({ characters: null, language: null, changes: { lineLetters: 0 } });
    fireEvent.click(await top(box));
    expect(field(box, "Maximum line length").value).toBe("No limit");
    fireEvent.click(within(box).getByRole("button", { name: "Regenerate all" }));
    await waitFor(() => expect(d.projects.foundAgain[0].hints!.changes).toEqual({ lineLetters: 0 }));
  });

  it("Regenerate starts with the project's own", async () => {
    const { d, box } = await regenerating({ characters: null, language: "pl", changes: { onePerson: 70, lineLetters: 80 } });
    expect((await top(box)).textContent).toBe("Advanced2 changed");
    fireEvent.click(await top(box));
    expect([says(box, "Similar voices"), says(box, "Maximum line length")]).toEqual(["70% alike", "80 letters, about 2 sentences"]);
    fireEvent.click(row(box, "Similar voices").getByRole("button", { name: "Use default" }));
    fireEvent.click(within(box).getByRole("button", { name: "Regenerate all" }));
    await waitFor(() => expect(d.projects.foundAgain[0].hints).toEqual({ characters: null, language: "pl", changes: { lineLetters: 80 } }));
  });
});

// Jakub, 25 Dec: "right now split more/join more is joined together": the slider was as narrow as the two words.
it("Split more and Join more are at the two ends of a slider that keeps its width", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  expect(css).toMatch(/\.adv-ends\{display:flex;justify-content:space-between/);
  expect(css).toMatch(/\.adv-row\{[^}]*grid-template-columns:40px minmax\(0,1fr\) 148px 128px /);
});

// Seen in my copy: in Regenerate, Advanced touched the fields above it.
it("Advanced keeps its distance from the fields in Regenerate too", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  expect(css).toMatch(/\.find\{display:flex;flex-direction:column;gap:16px/);
});

// Jakub, 25 Dec 18:25, on New project.
describe("New project's looks", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  it("\"Add background to those icons like in notifications\": the same square for both", async () => {
    const { box } = await newProject();
    fireEvent.click(await top(box));
    expect(box.querySelectorAll(".adv-row>.adv-icon>svg")).toHaveLength(NAMES.length);
    expect(css).toMatch(/\.note-icon,\.adv-icon\{[^}]*width:40px;height:40px;[^}]*background:color-mix/);
  });
  it("\"When you unselect find characters, make the fields grayed out not disappear\"; what was chosen is still there after", async () => {
    const { box } = await newProject();
    fireEvent.click(await top(box));
    fireEvent.change(within(box).getByLabelText("Characters"), { target: { value: "3" } });
    const auto = within(box).getByRole("checkbox", { name: "Find the characters and lines automatically" });
    const fields = () => [within(box).getByLabelText("Characters"), within(box).getByLabelText("Spoken language"), ].map((f) => f.matches(":disabled"));
    expect(fields()).not.toContain(true);
    fireEvent.click(auto);
    expect(fields()).not.toContain(false);
    expect(css).toMatch(/\.find:disabled\{opacity:\.45\}/);
    // Jakub, 25 Dec 18:38: "When you have advanced options extended and you uncheck find lines, it should collapse".
    const advanced = await top(box);
    expect([advanced.getAttribute("aria-expanded"), advanced.matches(":disabled"), within(box).queryByRole("slider")]).toEqual(["false", true, null]);
    fireEvent.click(auto);
    expect(fields()).not.toContain(true);
    expect((within(box).getByLabelText("Characters") as HTMLInputElement).value).toBe("3");
    expect((await top(box)).getAttribute("aria-expanded")).toBe("false");
  });
  it("\"Video label should also be gray like the \"Name\"\", and File and YouTube are in the corner of the drop area", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const box = await screen.findByRole("dialog", { name: "New project" });
    expect(within(box).getByText("Video").className).toBe(within(box).getByText("Name").className);
    expect(css).toMatch(/\.new:not\(\[data-picked\]\)>\.new-from>\.seg\{position:absolute;[^}]*right:12px/);
  });
});

// Jakub, 25 Dec 18:39: "remove this description. It is completely useless."
// 18:48: "should not be red button but just primary and regular box not warning... not ask you to regenerate just state".
it("Regenerate is a plain window with no description and the usual main button", async () => {
  const { box } = await regenerating();
  expect(box.querySelector("p,.dialog-p")).toBeNull();
  expect(box.getAttribute("aria-describedby")).toBeNull();
  expect(box.querySelector(".dialog-top [data-icon]")!.getAttribute("data-icon")).toBe("regenerate");
  expect(within(box).getByRole("button", { name: "Regenerate all" }).className).toBe("btn pri");
});

// batch16, 25 Dec: "Pause that starts a new line" wrapped, with its (i) in the middle.
it("a setting's name stays on one line", () => {
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  expect(css).toMatch(/\.adv-name>label\{white-space:nowrap\}/);
});

// Jakub, 25 Dec 18:53: "the scroll should only be on the content of this window. this way the line can go all the way
// through the right and you can still see the title".
it.each([["New project", newProject], ["Regenerate", regenerating]] as const)("%s scrolls only between its title and its buttons", async (_, start) => {
  const { box } = await start();
  expect([...box.children].map((c) => c.className)).toEqual(["dialog-top", "dialog-body", "dialog-actions"]);
  expect(box.classList.contains("dialog-large")).toBe(true);
  const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
  expect(css).toMatch(/\.dialog-large\{display:flex;flex-direction:column;padding:0;overflow:hidden\}/);
  expect(css).toMatch(/\.dialog-large>\.dialog-body\{[^}]*overflow-y:auto/);
});
