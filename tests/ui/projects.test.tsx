// DUB-6: the Projects tab creates projects from a video.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { edited, length } from "../../client/ui/src/features/projects/format";
import { desktop } from "./fakes/platform";

const NOW = new Date(2026, 11, 14, 15, 0).getTime();

async function projects() {
  const d = desktop();
  render(<App platform={d.platform} />);
  await screen.findByRole("heading", { name: "Projects" });
  return d;
}

const row = (name: string) => screen.getByText(name).closest(".tr") as HTMLElement;

describe("Projects tab (DUB-6)", () => {
  it("AC1: New project opens the picker and shows the row at once with its progress", async () => {
    const d = await projects();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(await screen.findByText("space-pirates-ep4")).toBeTruthy();
    expect(d.projects.created).toEqual(["C:\\videos\\space-pirates-ep4.mkv"]);
    expect(within(row("space-pirates-ep4")).getByText("Making playback copy")).toBeTruthy();
    act(() => void d.projects.update("p1", { percent: 62 }));
    expect(within(row("space-pirates-ep4")).getByRole("progressbar", { name: "Making playback copy" }).getAttribute("value")).toBe("62");
    expect(within(row("space-pirates-ep4")).getByText("62%")).toBeTruthy();
    expect(screen.queryByText("No projects yet")).toBeNull();
  });

  it("AC2: a finished copy shows its length, Edited and the row's actions", async () => {
    const d = await projects();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await screen.findByText("space-pirates-ep4");
    act(() => void d.projects.update("p1", { state: "ready", percent: null, lengthMs: 1_325_000, editedMs: Date.now() }));
    const r = row("space-pirates-ep4");
    expect(within(r).getByText("22:05")).toBeTruthy();
    expect(within(r).getByText("Just now")).toBeTruthy();
    expect(within(r).getByRole("button", { name: "Edit" })).toBeTruthy();
    fireEvent.click(within(r).getByRole("button", { name: "Host party" }));
    expect(d.host.starts).toBe(1);
  });

  it("AC3: lists saved projects as they come", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "a", name: "Space Pirates, episode 3", lengthMs: 1_300_000, editedMs: Date.now() - 86_400_000, state: "ready", percent: null },
      { id: "b", name: "Cooking show blooper", lengthMs: 192_000, editedMs: Date.now() - 20 * 86_400_000, state: "ready", percent: null },
    ];
    render(<App platform={d.platform} />);
    await screen.findByText("Cooking show blooper");
    const names = [...document.querySelectorAll("[data-name]")].map((n) => n.textContent);
    expect(names).toEqual(["Space Pirates, episode 3", "Cooking show blooper"]);
    expect(screen.getByText("3:12")).toBeTruthy();
  });

  it("AC4: an unreadable file says so and Remove asks first", async () => {
    const d = await projects();
    d.picker.next = "C:\\docs\\notes.txt";
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await screen.findByText("notes");
    act(() => void d.projects.update("p1", { state: "unreadable", percent: null }));
    expect(within(row("notes")).getByText("Can't read this video")).toBeTruthy();
    fireEvent.click(within(row("notes")).getByRole("button", { name: "Remove" }));
    const dialog = screen.getByRole("alertdialog", { name: "Remove notes?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove project" }));
    await waitFor(() => expect(screen.queryByText("notes")).toBeNull());
    expect(d.projects.removed).toEqual(["p1"]);
  });

  it("AC5: FFmpeg missing: the status bar says so and no row is added", async () => {
    const d = await projects();
    d.projects.failCreate = "FFmpeg is missing. Install it, then try again.";
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(await screen.findByText("FFmpeg is missing. Install it, then try again.")).toBeTruthy();
    expect(screen.getByText("FFmpeg is missing. Install it, then try again.").closest("footer [role=status]")).toBeTruthy();
    expect(screen.getByText("No projects yet")).toBeTruthy();
  });

  it("AC6: an unfinished copy offers Try again", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "a", name: "cut", lengthMs: null, editedMs: Date.now(), state: "unfinished", percent: null }];
    render(<App platform={d.platform} />);
    const r = (await screen.findByText("cut")).closest(".tr") as HTMLElement;
    expect(within(r).getByText("Playback copy unfinished")).toBeTruthy();
    fireEvent.click(within(r).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(d.projects.retried).toEqual(["a"]));
    expect(await within(r).findByText("Making playback copy")).toBeTruthy();
  });

  it("New project opens one picker at a time (Jakub's build stacked seven)", async () => {
    const d = await projects();
    let answer: (p: string | null) => void = () => {};
    let asked = 0;
    d.picker.video = () => { asked++; return new Promise((r) => { answer = r; }); };
    const button = screen.getByRole("button", { name: "New project" }) as HTMLButtonElement;
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(asked).toBe(1);
    expect(button.disabled).toBe(true);
    await act(async () => answer(null));
    expect(button.disabled).toBe(false);
  });

  it("keeps newest-edited first while copies finish, the same order a restart shows", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "new", name: "short clip", lengthMs: 20_000, editedMs: Date.now() - 1_000, state: "ready", percent: null },
      { id: "old", name: "long episode", lengthMs: null, editedMs: Date.now() - 60_000, state: "copying", percent: 90 },
    ];
    render(<App platform={d.platform} />);
    await screen.findByText("long episode");
    act(() => void d.projects.update("old", { state: "ready", percent: null, lengthMs: 600_000, editedMs: Date.now() }));
    const names = [...document.querySelectorAll("[data-name]")].map((n) => n.textContent);
    expect(names).toEqual(["long episode", "short clip"]);
  });

  it("Host party on a project opens the lobby with that project picked, not 'No projects yet'", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "a", name: "Space Pirates, episode 3", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null },
      { id: "b", name: "Cooking show blooper", lengthMs: 192_000, editedMs: Date.now() - 1000, state: "ready", percent: null },
    ];
    render(<App platform={d.platform} />);
    fireEvent.click(within(await waitFor(() => row("Cooking show blooper"))).getByRole("button", { name: "Host party" }));
    act(() => d.host.emit({ status: "open", code: "TCT-552" }));
    const pick = (await screen.findByLabelText("Project")) as HTMLSelectElement;
    await waitFor(() => expect(pick.selectedOptions[0]?.textContent).toBe("Cooking show blooper"));
    expect([...pick.options].map((o) => o.textContent)).toContain("Space Pirates, episode 3");
    expect(screen.queryByText("No projects yet")).toBeNull();
    expect(screen.queryByText("Pick a project to see its characters here.")).toBeNull();
    expect(screen.queryByText(/No project picked/)).toBeNull();
    expect(screen.getByText("✕ No characters found yet")).toBeTruthy();
  });

  it("a cancelled picker does nothing", async () => {
    const d = await projects();
    d.picker.next = null;
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(d.projects.created).toEqual([]);
  });

  it("search filters by name", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "a", name: "Space Pirates", lengthMs: 1, editedMs: 1, state: "ready", percent: null },
      { id: "b", name: "Penguins", lengthMs: 1, editedMs: 1, state: "ready", percent: null },
    ];
    render(<App platform={d.platform} />);
    await screen.findByText("Penguins");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search projects" }), { target: { value: "pira" } });
    expect(screen.queryByText("Penguins")).toBeNull();
    expect(screen.getByText("Space Pirates")).toBeTruthy();
  });
});

describe("Settings Storage (DUB-6 AC7)", () => {
  it("shows the projects folder and Change picks a new one", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    expect(await screen.findByText(d.projects.where)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(await screen.findByText("D:\\Dubbing")).toBeTruthy();
    expect(screen.getByText("Projects folder changed").closest("footer [role=status]")).toBeTruthy();
  });
});

describe("formats", () => {
  it("length", () => {
    expect([length(0), length(192_000), length(1_325_000), length(3_725_000), length(null)]).toEqual(["0:00", "3:12", "22:05", "1:02:05", ""]);
  });
  it("edited", () => {
    expect(edited(NOW - 10_000, NOW)).toBe("Just now");
    expect(edited(NOW - 5 * 60_000, NOW)).toBe("5 min ago");
    expect(edited(NOW - 3 * 3_600_000, NOW)).toBe("Today");
    expect(edited(NOW - 86_400_000, NOW)).toBe("Yesterday");
    expect(edited(new Date(2026, 11, 2, 9).getTime(), NOW)).toBe("Dec 2");
    expect(edited(new Date(2025, 10, 28, 9).getTime(), NOW)).toBe("Nov 28, 2025");
  });
  it("the progress bar uses the primary colour", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/progress\{[^}]*accent-color:var\(--primary\)/);
  });
});
