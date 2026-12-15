// DUB-17: keep only parts of the video, at import and later in the line editor.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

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
    await within(dialog).findByRole("button", { name: "Replace" });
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
    // Back on Projects, where the row shows the new copy being made.
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
    expect(within(row).getByText("Making playback copy")).toBeTruthy();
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
