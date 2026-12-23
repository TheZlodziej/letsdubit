// DUB-103: the line editor marks characters with no lines (Jakub, 23 Dec: "mark people with no lines in the
// list (should be removed)"). docs/tasks/no-lines-mark/design.md.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "q", name: "Quiet", colour: "#2FBAA4" }],
  lines: [
    { id: "a", character: "v", startMs: 2_000, endMs: 3_000, text: "Early." },
    { id: "b", character: null, startMs: 20_000, endMs: 22_000, text: "There." },
  ],
};

async function editor() {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null } as Project];
  d.projects.scripts.p = structuredClone(SCRIPT);
  render(<App platform={d.platform} />);
  const row = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(row.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await waitFor(() => expect(chars()).toHaveLength(2));
}
const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).queryAllByRole("option");
/** The names of the characters marked "No lines". */
const marked = () => chars().filter((r) => within(r).queryByText("No lines")).map((r) => r.querySelector(".ed-name")!.textContent);
const line = (text: string) => within(screen.getByRole("listbox", { name: "Lines" })).getByText(text);

afterEach(cleanup);

describe("Characters with no lines are marked (DUB-103)", () => {
  it("only the character without lines is marked, and stays in the list", async () => {
    await editor();
    expect(marked()).toEqual(["Quiet"]);
  });

  it("the mark comes when the last line goes, before Save, and Ctrl+Z takes it back", async () => {
    await editor();
    fireEvent.click(line("Early."));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(marked()).toEqual(["Vela", "Quiet"]);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(marked()).toEqual(["Quiet"]);
  });

  it("the mark goes when the character gets a line", async () => {
    await editor();
    fireEvent.click(chars()[1]);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(marked()).toEqual([]);
  });

  it("is in the warning colour and is never cut or wrapped", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const rule = css.match(/\n\.ed-none\{([^}]+)\}/)?.[1] ?? "";
    expect(rule).toContain("color:var(--warn)");
    expect(rule).toContain("white-space:nowrap");
  });
});
