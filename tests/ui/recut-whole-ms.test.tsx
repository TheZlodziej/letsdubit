// DUB-17 fix (Jakub, 20 Dec): "When I tried to delete end of the video and save the project ... i got an error:
// invalid args parts for command project_recut: invalid type: floating point 228983.349609375, expected u64".
// The desktop app takes whole milliseconds, so every kind of delete must send whole numbers.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";
import { partsWithout } from "../../client/ui/src/features/editor/cuts";

const pilot: Project = { id: "p", name: "Pilot", lengthMs: 300_000, editedMs: Date.now(), state: "ready", percent: null };

async function editor() {
  const d = desktop();
  d.projects.rows = [pilot];
  render(<App platform={d.platform} />);
  const name = await screen.findByText(pilot.name, { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: `Edit ${pilot.name}` }));
  await screen.findByLabelText(`${pilot.name} video`);
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
  const o = document.querySelector("[data-original]") as HTMLElement;
  o.getBoundingClientRect = () => ({ left: 0, right: 12_000, top: 0, bottom: 28, width: 12_000, height: 28, x: 0, y: 0, toJSON() {} });
  return { d, o };
}

async function save(d: ReturnType<typeof desktop>) {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
  await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
  const flat = d.projects.recuts[0].parts.flat();
  expect(flat.every(Number.isInteger), `parts sent: ${JSON.stringify(d.projects.recuts[0].parts)}`).toBe(true);
}

describe("Deleting parts of the video sends whole milliseconds (Jakub, 20 Dec)", () => {
  // 40 px a second: a pointer at x 9159.33 is 228983.25 ms, not a whole number.
  const x = 9159.334;

  it("Delete from here to the end", async () => {
    const { d, o } = await editor();
    fireEvent.contextMenu(o, { clientX: x });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from here to the end" }));
    await save(d);
  });

  it("Delete from the start to here", async () => {
    const { d, o } = await editor();
    fireEvent.contextMenu(o, { clientX: x });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from the start to here" }));
    await save(d);
  });

  it("a dragged part, deleted with the button", async () => {
    const { d, o } = await editor();
    const ev = (type: string, at: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: at, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", 1000.37);
    ev("pointermove", x);
    ev("pointerup", x);
    fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: /^Delete / }));
    await save(d);
  });

  it("the parts left are whole milliseconds whatever the cut", () => {
    const left = partsWithout([[0, 300_000.5]], [[1_000.25, 2_000.75], [228_983.349609375, 300_000.5]]);
    expect(left.flat().every(Number.isInteger)).toBe(true);
  });
});
