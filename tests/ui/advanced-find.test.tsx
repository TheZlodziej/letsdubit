// DUB-142 (Jakub, 25 Dec): "maybe this value (and others like that) should be configurable in "advanced settings" or
// something... (per project)?", "call it maximum line length (~about X sentences)", "Each setting should have (i) icon
// that explains how the setting will affect the outcome".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { FindHints } from "../../client/ui/src/ports";
import { create } from "./fakes/create";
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
  return { d, box: screen.getByRole("alertdialog", { name: "Regenerate the lines of Pilot?" }) };
}
const top = (box: HTMLElement) => within(box).findByRole("button", { name: /^Advanced/ });
const NAMES = ["Similar voices", "Shortest speaking time", "Pause that starts a new line", "Maximum line time", "Maximum line length"];
const slider = (box: HTMLElement, name: string) => within(box).getByRole("slider", { name }) as HTMLInputElement;
const row = (box: HTMLElement, name: string) => within(within(box).getByRole("group", { name }));
const says = (box: HTMLElement, name: string) => slider(box, name).getAttribute("aria-valuetext");
const move = (box: HTMLElement, name: string, value: number) => fireEvent.change(slider(box, name), { target: { value: String(value) } });

describe.each([["New project", newProject], ["Regenerate", regenerating]] as const)("%s: Advanced", (_, start) => {
  it("is closed at first; open, it has every setting at its default", async () => {
    const { box } = await start();
    expect((await top(box)).getAttribute("aria-expanded")).toBe("false");
    expect(within(box).queryByRole("slider")).toBeNull();
    fireEvent.click(await top(box));
    expect(NAMES.map((n) => says(box, n))).toEqual(["55% alike", "2 s", "1 s", "20 s", "No limit"]);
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
    expect((await top(box)).textContent).toBe("Advanced (1 changed)");
  });

  it("what makes a person is off, and says why, while the number of characters is given", async () => {
    const { box } = await start();
    fireEvent.click(await top(box));
    const off = () => NAMES.map((n) => slider(box, n).disabled);
    expect(off()).toEqual([false, false, false, false, false]);
    expect(within(box).queryByText(/are only used while Characters/)).toBeNull();
    fireEvent.change(within(box).getByLabelText("Characters"), { target: { value: "2" } });
    expect(off()).toEqual([true, true, false, false, false]);
    expect(within(box).getByText(/are only used while Characters is on Detect automatically/)).toBeTruthy();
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
    move(box, "Maximum line length", 120);
    move(box, "Maximum line time", 10_000);
    move(box, "Maximum line time", 20_000);
    await create(box);
    await waitFor(() => expect(d.projects.hints).toEqual([{ characters: null, language: null, changes: { lineLetters: 120 } }]));
  });

  it("Regenerate starts with the project's own", async () => {
    const { d, box } = await regenerating({ characters: null, language: "pl", changes: { onePerson: 70, lineLetters: 80 } });
    expect((await top(box)).textContent).toBe("Advanced (2 changed)");
    fireEvent.click(await top(box));
    expect([says(box, "Similar voices"), says(box, "Maximum line length")]).toEqual(["70% alike", "80 letters, about 2 sentences"]);
    fireEvent.click(row(box, "Similar voices").getByRole("button", { name: "Use default" }));
    fireEvent.click(within(box).getByRole("button", { name: "Regenerate all" }));
    await waitFor(() => expect(d.projects.foundAgain[0].hints).toEqual({ characters: null, language: "pl", changes: { lineLetters: 80 } }));
  });
});
