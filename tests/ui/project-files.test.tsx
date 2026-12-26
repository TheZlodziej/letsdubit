// DUB-52: projects exported as .dubit project files and imported back (Jakub, 20 Dec 13:02).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const READY: Project = { id: "p1", name: "Space Pirates", lengthMs: 60_000, editedMs: Date.now() - 60_000, state: "ready", percent: null, characters: 3, lines: 40 };

async function projects(rows: Project[] = [READY], before?: (d: ReturnType<typeof desktop>) => void) {
  const d = desktop();
  d.projects.rows = rows;
  before?.(d);
  render(<App platform={d.platform} />);
  await screen.findByRole("heading", { name: "Projects" });
  if (rows.length) await screen.findByText(rows[rows.length - 1].name, { selector: "[data-name]" });
  return d;
}

const row = (name: string) => screen.getByText(name, { selector: "[data-name]" }).closest(".tr") as HTMLElement;
const status = () => screen.getByRole("status").textContent;
const menu = (name: string) => { fireEvent.contextMenu(row(name)); return screen.getByRole("menu"); };

describe("Export project (DUB-52)", () => {
  it("asks where with <name>.dubit, says it's exporting, then where it went", async () => {
    const d = await projects();
    fireEvent.click(within(menu("Space Pirates")).getByRole("menuitem", { name: "Export project" }));
    await waitFor(() => expect(d.projects.exported).toEqual([{ id: "p1", path: "D:\\Backups\\Space Pirates.dubit" }]));
    expect(d.picker.saveNames).toEqual(["Space Pirates"]);
    expect(status()).toContain("Exporting “Space Pirates”…");
    await act(async () => d.projects.pending!.done());
    expect(status()).toContain("Saved to");
    fireEvent.click(within(screen.getByRole("status")).getByRole("button"));
    expect(d.projects.shown).toEqual(["D:\\Backups\\Space Pirates.dubit"]);
  });

  it("is offered only for a ready project", async () => {
    await projects([{ ...READY, id: "p2", name: "Copying", state: "copying", percent: 10 }, { ...READY, id: "p3", name: "Broken", state: "unfinished" }, READY]);
    expect(within(menu("Space Pirates")).getByRole("menuitem", { name: "Export project" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    for (const name of ["Copying", "Broken"]) {
      expect(within(menu(name)).queryByRole("menuitem", { name: "Export project" })).toBeNull();
      fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    }
  });

  it("does nothing when the save dialog is closed", async () => {
    const d = await projects();
    d.picker.nextSave = null;
    fireEvent.click(within(menu("Space Pirates")).getByRole("menuitem", { name: "Export project" }));
    await waitFor(() => expect(d.picker.saveNames).toHaveLength(1));
    expect(d.projects.exported).toEqual([]);
  });

  it("says why it couldn't, in red", async () => {
    const d = await projects();
    fireEvent.click(within(menu("Space Pirates")).getByRole("menuitem", { name: "Export project" }));
    await waitFor(() => expect(d.projects.pending).not.toBeNull());
    await act(async () => d.projects.pending!.fail("@disk_full"));
    expect(screen.getByText("Failed to export “Space Pirates” because your disk is full.").className).toContain("footer-error");
  });
});

describe("Import project (DUB-52)", () => {
  it("picks a .dubit file, says it's importing, then lists the project", async () => {
    const d = await projects([]);
    fireEvent.click(screen.getByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.imported).toEqual(["D:\\Shared\\Space Pirates.dubit"]));
    expect(status()).toContain("Importing “Space Pirates.dubit”…");
    expect(screen.getByRole("button", { name: "Import project" })).toHaveProperty("disabled", true);
    await act(async () => d.projects.pending!.done());
    expect(within(row("Space Pirates")).getByText("14")).toBeTruthy();
    expect(status()).toContain("“Space Pirates” successfully imported.");
  });

  it("says when a file isn't a project file", async () => {
    const d = await projects([]);
    fireEvent.click(screen.getByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.pending).not.toBeNull());
    await act(async () => d.projects.pending!.fail("@not_project_file"));
    expect(screen.getByText("Failed to import “Space Pirates.dubit” because it isn't a Let's dub it! project file.").className).toContain("footer-error");
    expect(screen.getByText("No projects yet")).toBeTruthy();
  });

  it("imports a project file the app was opened with", async () => {
    const d = await projects([], (d) => { d.projects.openedFirst = ["C:\\Users\\jakub\\Downloads\\Space Pirates.dubit"]; });
    await waitFor(() => expect(d.projects.imported).toEqual(["C:\\Users\\jakub\\Downloads\\Space Pirates.dubit"]));
    await act(async () => d.projects.pending!.done());
    expect(row("Space Pirates")).toBeTruthy();
  });

  it("imports a project file opened while the app runs", async () => {
    const d = await projects([]);
    // Projects listens once its effects have run, which on a slow runner can be after the heading shows (macOS CI, 21 Dec).
    await waitFor(() => expect(d.projects.openedListeners).toHaveLength(1));
    act(() => d.projects.open("C:\\Users\\jakub\\Downloads\\Robots.dubit"));
    await waitFor(() => expect(d.projects.imported).toEqual(["C:\\Users\\jakub\\Downloads\\Robots.dubit"]));
    await act(async () => d.projects.pending!.done());
    expect(row("Robots")).toBeTruthy();
  });

  // Windows CI, 20 Dec: a file opened before Projects listened was lost by the fake, unlike the desktop, which keeps it.
  it("imports a project file opened before Projects listens", async () => {
    const d = desktop();
    d.projects.open("C:\\Users\\jakub\\Downloads\\Robots.dubit");
    render(<App platform={d.platform} />);
    await waitFor(() => expect(d.projects.imported).toEqual(["C:\\Users\\jakub\\Downloads\\Robots.dubit"]));
    await act(async () => d.projects.pending!.done());
    expect(await screen.findByText("Robots", { selector: "[data-name]" })).toBeTruthy();
  });

  // Jakub, 20 Dec 13:51: "prompt user that the project is already there. Ask him if he wants to import it again".
  it("asks before importing a project that is already there, and imports another copy on Import again", async () => {
    const d = await projects();
    d.projects.there["D:\\Shared\\Space Pirates.dubit"] = "Space Pirates";
    fireEvent.click(screen.getByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.pending).not.toBeNull());
    await act(async () => d.projects.pending!.done());
    const ask = screen.getByRole("alertdialog", { name: "“Space Pirates” is already in Projects" });
    expect(screen.getAllByText("Space Pirates", { selector: "[data-name]" })).toHaveLength(1);
    fireEvent.click(within(ask).getByRole("button", { name: "Import again" }));
    await waitFor(() => expect(d.projects.importsAgain).toEqual([false, true]));
    await act(async () => d.projects.pending!.done());
    expect(screen.getAllByText("Space Pirates", { selector: "[data-name]" })).toHaveLength(2);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("imports nothing on Cancel", async () => {
    const d = await projects();
    d.projects.there["D:\\Shared\\Space Pirates.dubit"] = "Space Pirates";
    fireEvent.click(screen.getByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.pending).not.toBeNull());
    await act(async () => d.projects.pending!.done());
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.projects.importsAgain).toEqual([false]);
    expect(screen.getAllByText("Space Pirates", { selector: "[data-name]" })).toHaveLength(1);
  });
});

// A video opens New project since DUB-169 (Jakub, 26 Dec).
// Jakub, 22 Dec: "dropping a .dubit file on projects tab should start importing the project".
describe("A file dropped on Projects (DUB-83, DUB-169)", () => {
  const FILE = "D:\\Shared\\Space Pirates.dubit";
  const zone = () => screen.queryByText("Drop a video or a project file here");
  const listening = async (rows?: Project[]) => {
    const d = await projects(rows);
    await waitFor(() => expect(d.picker.drags).toHaveLength(1));
    return d;
  };
  const drop = (d: ReturnType<typeof desktop>, ...paths: string[]) => act(async () => d.picker.drag({ kind: "drop", paths }));

  it("shows where to drop while it's dragged over, then imports it", async () => {
    const d = await listening([]);
    expect(zone()).toBeNull();
    act(() => d.picker.drag({ kind: "over" }));
    expect(zone()).toBeTruthy();
    await drop(d, FILE);
    expect(zone()).toBeNull();
    expect(d.projects.imported).toEqual([FILE]);
    expect(status()).toContain("Importing “Space Pirates.dubit”…");
    await act(async () => d.projects.pending!.done());
    expect(row("Space Pirates")).toBeTruthy();
    expect(status()).toContain("“Space Pirates” successfully imported.");
  });

  it("imports nothing when the drag leaves", async () => {
    const d = await listening();
    act(() => d.picker.drag({ kind: "over" }));
    act(() => d.picker.drag({ kind: "leave" }));
    expect(zone()).toBeNull();
    expect(d.projects.imported).toEqual([]);
  });

  it("imports several one after another, leaving out other files", async () => {
    const d = await listening([]);
    await drop(d, FILE, "D:\\Shared\\notes.txt", "/home/j/Robots.DUBIT");
    expect(d.projects.imported).toEqual([FILE]);
    await act(async () => d.projects.pending!.done());
    await waitFor(() => expect(d.projects.imported).toEqual([FILE, "/home/j/Robots.DUBIT"]));
    await act(async () => d.projects.pending!.done());
  });

  it("says when it's neither a video nor a project file", async () => {
    const d = await listening();
    await drop(d, "C:\\docs\\notes.txt");
    expect(screen.getByText("“notes.txt” isn't a video or a project file.").className).toContain("footer-error");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(d.projects.imported).toEqual([]);
  });

  it("a video opens New project with it picked, and New project opened later is empty", async () => {
    const d = await listening();
    await drop(d, "C:\\docs\\notes.txt", "C:\\videos\\Pilot.MP4");
    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(await within(dialog).findByLabelText("From")).toBeTruthy();
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).placeholder).toBe("Pilot");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Create project" })).toHaveProperty("disabled", false));
    expect(d.projects.imported).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(within(screen.getByRole("dialog", { name: "New project" })).getByText("Drop a video here")).toBeTruthy();
  });

  it("a video no project can be made of is refused in New project, with why", async () => {
    const d = await listening();
    d.projects.preview = async () => { throw "@only_sound"; };
    await drop(d, "C:\\videos\\song.mp4");
    expect(await within(screen.getByRole("dialog", { name: "New project" })).findByText("Failed to open “song.mp4” because it has only sound and no picture. Pick another video.")).toBeTruthy();
  });

  it("a video dropped with a project file is left out", async () => {
    const d = await listening([]);
    await drop(d, "C:\\videos\\Pilot.mp4", FILE);
    expect(d.projects.imported).toEqual([FILE]);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => d.projects.pending!.done());
  });

  it("asks about a project that is already there", async () => {
    const d = await listening();
    d.projects.there[FILE] = "Space Pirates";
    await drop(d, FILE);
    await act(async () => d.projects.pending!.done());
    expect(screen.getByRole("alertdialog", { name: "“Space Pirates” is already in Projects" })).toBeTruthy();
    // Another drop waits for the answer.
    act(() => d.picker.drag({ kind: "over" }));
    expect(zone()).toBeNull();
    await drop(d, "D:\\Robots.dubit");
    expect(d.projects.imported).toEqual([FILE]);
  });

  it("leaves the drop to New project while it's open", async () => {
    const d = await listening();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await waitFor(() => expect(d.picker.drags).toHaveLength(2));
    act(() => d.picker.drag({ kind: "over" }));
    expect(zone()).toBeNull();
    await drop(d, FILE);
    expect(within(screen.getByRole("dialog", { name: "New project" })).getByRole("alert").textContent).toContain("“Space Pirates.dubit” isn't a video");
    expect(d.projects.imported).toEqual([]);
  });

  it("takes no other file while one is imported", async () => {
    const d = await listening([]);
    await drop(d, FILE);
    act(() => d.picker.drag({ kind: "over" }));
    expect(zone()).toBeNull();
    await drop(d, "D:\\Robots.dubit");
    expect(d.projects.imported).toEqual([FILE]);
    await act(async () => d.projects.pending!.done());
  });

  it("the drop zone covers the list, however long it is (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.list-drop\{[^}]*position:relative/);
    expect(css).toMatch(/\.list-drop>\.drop\{[^}]*position:absolute;inset:0 var\(--edge\) var\(--edge\);height:auto/);
    // A long list showed under the zone.
    expect(css).toMatch(/\.list-drop:has\(>\.drop\)>\.scroll\{visibility:hidden\}/);
  });
});
