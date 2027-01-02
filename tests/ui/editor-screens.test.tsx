// DUB-219: the accepted screens U9 to U13.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

afterEach(cleanup);
const css = readFileSync("client/ui/src/components/app.css", "utf8");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const bar = () => document.querySelector(".footer-status")!.textContent!;
const row = (more: Partial<Project> = {}): Project => ({ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: 1, state: "ready", percent: null, ...more });
const line = (id: string, character: string | null, startMs: number, text: string) => ({ id, character, startMs, endMs: startMs + 1000, text });
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
  lines: [line("1", "v", 1000, "Hold the course"), line("2", "b", 3000, "The engines"), line("3", null, 5000, "Ha"), line("4", null, 7000, "Ho")],
};
const many = (n: number): Script => ({ ...SCRIPT, characters: Array.from({ length: n }, (_, i) => ({ id: i ? `c${i}` : "v", name: `Person ${i + 1}`, colour: "#A98BFF" })), lines: [line("1", "v", 1000, "Hi")] });

async function open(script = SCRIPT, set?: (d: ReturnType<typeof desktop>) => void) {
  const d = desktop();
  d.projects.rows = [row()];
  d.projects.scripts.p = script;
  set?.(d);
  render(<App platform={d.platform} />);
  await screen.findByText("Pilot", { selector: "[data-name]" });
  press("Edit Pilot");
  return d;
}
const blocks = () => [...document.querySelectorAll<HTMLElement>(".tl-block")];
const outlined = () => blocks().filter((b) => b.dataset.outline).map((b) => b.textContent);
const shown = () => [...document.querySelectorAll(".ed-lines [data-line]")].map((l) => l.getAttribute("data-line"));
const ready = () => waitFor(() => expect(blocks().length).toBeGreaterThan(0));

describe("U9. Unassigned lines are counted", () => {
  it("in Projects, under the name", async () => {
    const d = desktop();
    d.projects.rows = [row({ unassigned: 2 }), row({ id: "q", name: "Done", unassigned: 0 })];
    render(<App platform={d.platform} />);
    expect(await screen.findByText("2 lines are Unassigned")).toBeTruthy();
    expect(document.querySelector('[data-project="q"] .status')).toBeNull();
  });

  it("in the lines editor, where Show shows only those", async () => {
    await open();
    await ready();
    expect(bar()).toContain("2 lines are Unassigned, so they keep the original voice.");
    press("Show");
    expect(shown()).toEqual(["3", "4"]);
    expect(screen.queryByRole("button", { name: "Show" })).toBeNull();
  });

  it("not when every line has a character", async () => {
    await open({ ...SCRIPT, lines: SCRIPT.lines.slice(0, 2) });
    await ready();
    expect(bar()).not.toContain("Unassigned");
  });
});

describe("U10. A damaged lines file", () => {
  it("shows a window, with the folder, Projects and Try again", async () => {
    let broken = true;
    const d = await open(SCRIPT, (x) => { const read = x.projects.script.bind(x.projects); x.projects.script = async (id) => { if (broken) throw "@damaged"; return read(id); }; });
    const ask = await screen.findByRole("alertdialog", { name: "Failed to open the lines" });
    // Its three buttons fit.
    expect(ask.className).toContain("dialog-wide");
    expect(ask.textContent).toContain("A file of this project is damaged. Nothing in it was changed.");
    fireEvent.click(within(ask).getByRole("button", { name: "Reveal in File Explorer" }));
    expect(d.projects.revealed).toEqual(["p"]);
    fireEvent.click(within(ask).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("alertdialog", { name: "Failed to open the lines" })).toBeTruthy();
    broken = false;
    press("Try again");
    await ready();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each(["Back to Projects", "Close"])("%s goes back to Projects", async (name) => {
    await open(SCRIPT, (x) => { x.projects.script = async () => { throw "@damaged"; }; });
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));
    expect(await screen.findByText("Pilot", { selector: "[data-name]" })).toBeTruthy();
  });
});

describe("U11. At most 20 characters", () => {
  it("Add goes off at 20 and says why on hover", async () => {
    await open(many(19));
    await ready();
    press("Add character");
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    await waitFor(() => expect(button("Add character").disabled).toBe(true));
    expect(button("Add character").title).toBe("A project can have at most 20 characters.");
    // A button that is off gets no pointer, so no title either, unless the stylesheet lets it.
    expect(button("Add character").dataset.why).toBe("true");
    expect(css).toMatch(/\.tb\[data-why\]:disabled[^{]*\{pointer-events:auto\}/);
    fireEvent.contextMenu(blocks()[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to" }));
    expect((screen.getByRole("menuitem", { name: "New character…" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a project that has more still opens and saves", async () => {
    const d = await open(many(23));
    await ready();
    fireEvent.click(document.querySelector('[data-line="1"]')!);
    press("Start +0.5 s");
    press("Save");
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].characters).toHaveLength(23);
  });
});

describe("U12. Lines the search hides", () => {
  it("are dimmed on the timeline, without an outline", async () => {
    await open();
    await ready();
    fireEvent.click(document.querySelector('[data-line="1"]')!);
    expect(outlined()).toEqual(["Hold the course"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search lines" }), { target: { value: "engines" } });
    expect(blocks().filter((b) => !b.dataset.hidden).map((b) => b.textContent)).toEqual(["The engines"]);
    expect(outlined()).toEqual([]);
    expect(css).toMatch(/\.tl-block\[data-hidden\]\{opacity:\.\d/);
  });
});

describe("U13. Only ticked lines have the outline", () => {
  it("the open one has none once others are ticked", async () => {
    await open();
    await ready();
    fireEvent.click(screen.getByLabelText("Tick line 1"));
    fireEvent.click(screen.getByLabelText("Tick line 2"));
    fireEvent.click(document.querySelector('[data-line="3"]')!);
    expect(outlined()).toEqual(["Hold the course", "The engines"]);
    // Only the outline rule draws one.
    expect(css.match(/\.tl-block[^{\n]*\{[^}]*outline:2px/g)).toHaveLength(1);
  });
});
