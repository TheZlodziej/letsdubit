// DUB-6: the Projects tab creates projects from a video.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { dateTime, length } from "../../client/ui/src/features/projects/format";
import { desktop, FakeMic, FakeSpeech, FakeTakes } from "./fakes/platform";
import { Status } from "../../client/ui/src/components/Status";
import { openSettings } from "./fakes/settings";
import type { Project } from "../../client/ui/src/ports";
import { create } from "./fakes/create";
import { choose, optionsOf } from "./fakes/select";
import { card } from "./fakes/play";
import { order } from "./fakes/menu";

const NOW = new Date(2026, 11, 14, 15, 0).getTime();

async function projects() {
  const d = desktop();
  render(<App platform={d.platform} />);
  await screen.findByRole("heading", { name: "Projects" });
  return d;
}

const row = (name: string) => screen.getByText(name, { selector: "[data-name]" }).closest(".tr") as HTMLElement;

/** New project: a name (optional), Choose video (the fake picker answers), then Create project. */
async function newProject(name?: string) {
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  const dialog = screen.getByRole("dialog", { name: "New project" });
  if (name !== undefined) fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: name } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
  await within(dialog).findByRole("button", { name: "Change video" }).catch(() => undefined);
  await create(dialog);
}

describe("Projects tab (DUB-6)", () => {
  it("AC1: New project opens the picker and shows the row at once with its progress", async () => {
    const d = await projects();
    await newProject();
    expect(await screen.findByText("space-pirates-ep4")).toBeTruthy();
    expect(d.projects.created).toEqual(["C:\\videos\\space-pirates-ep4.mkv"]);
    expect(within(row("space-pirates-ep4")).getByText("Copying files…")).toBeTruthy();
    act(() => void d.projects.update("p1", { percent: 62 }));
    expect(within(row("space-pirates-ep4")).getByRole("progressbar", { name: "Copying files…" }).getAttribute("value")).toBe("62");
    expect(within(row("space-pirates-ep4")).getByText("62%")).toBeTruthy();
    expect(screen.queryByText("No projects yet")).toBeNull();
  });

  it("AC2: a finished copy shows its length, Edited and the row's actions", async () => {
    const d = await projects();
    await newProject();
    await screen.findByText("space-pirates-ep4");
    const at = Date.now();
    act(() => void d.projects.update("p1", { state: "ready", percent: null, lengthMs: 1_325_000, editedMs: at }));
    const r = row("space-pirates-ep4");
    expect(within(r).getByText("22:05")).toBeTruthy();
    // The date as Dubbed videos shows it (DUB-51).
    expect(within(r).getByText(dateTime(at))).toBeTruthy();
    expect(within(r).getByRole("button", { name: "Edit space-pirates-ep4" })).toBeTruthy();
    fireEvent.contextMenu(r);
    fireEvent.click(screen.getByRole("menuitem", { name: "Play" }));
    // Play opens with the project kept; the party starts from the Host card (DUB-36).
    expect(d.host.starts).toBe(0);
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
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

  it("AC4: an unreadable file says so and Delete asks first", async () => {
    const d = await projects();
    d.picker.next = "C:\\docs\\notes.mp4";
    await newProject();
    await screen.findByText("notes");
    act(() => void d.projects.update("p1", { state: "unreadable", percent: null }));
    expect(within(row("notes")).getByText("This video can't be read")).toBeTruthy();
    fireEvent.click(within(row("notes")).getByRole("button", { name: "Delete notes" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete “notes”?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(screen.queryByText("notes")).toBeNull());
    expect(d.projects.removed).toEqual(["p1"]);
  });

  it("AC5: FFmpeg missing: a notification says so, New project stays open and no row is added", async () => {
    const d = await projects();
    d.projects.failCreate = "@no_ffmpeg";
    await newProject();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Failed to create the project because FFmpeg is missing.");
    expect(screen.getByRole("dialog", { name: "New project" })).toBeTruthy();
    expect(screen.getByText("No projects yet")).toBeTruthy();
  });

  it("AC6: an unfinished copy offers Try again", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "a", name: "cut", lengthMs: null, editedMs: Date.now(), state: "unfinished", percent: null }];
    render(<App platform={d.platform} />);
    const r = (await screen.findByText("cut")).closest(".tr") as HTMLElement;
    expect(within(r).getByText("Unfinished, try again")).toBeTruthy();
    fireEvent.click(within(r).getByRole("button", { name: "Try again cut" }));
    await waitFor(() => expect(d.projects.retried).toEqual(["a"]));
    expect(await within(r).findByText("Copying files…")).toBeTruthy();
  });

  it("Choose video opens one picker at a time (Jakub's build stacked seven)", async () => {
    const d = await projects();
    let answer: (p: string | null) => void = () => {};
    let asked = 0;
    d.picker.video = () => { asked++; return new Promise((r) => { answer = r; }); };
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const button = within(screen.getByRole("dialog", { name: "New project" })).getByRole("button", { name: "Select from files" }) as HTMLButtonElement;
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

  it("Play on a project opens the lobby with that project picked, not 'No projects yet'", async () => {
    const d = desktop();
    d.projects.rows = [
      { id: "a", name: "Space Pirates, episode 3", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null },
      { id: "b", name: "Cooking show blooper", lengthMs: 192_000, editedMs: Date.now() - 1000, state: "ready", percent: null },
    ];
    render(<App platform={d.platform} />);
    fireEvent.contextMenu(await waitFor(() => row("Cooking show blooper")));
    fireEvent.click(screen.getByRole("menuitem", { name: "Play" }));
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    // The host plays everyone until players join.
    act(() => d.host.emit({ status: "open", code: "TCT-552" }));
    await waitFor(() => expect(screen.getByLabelText("Project").textContent).toBe("Cooking show blooper"));
    expect(optionsOf(() => screen.getByLabelText("Project"))).toContain("Space Pirates, episode 3");
    expect(screen.queryByText("No projects yet")).toBeNull();
    expect(screen.queryByText("Pick a project to see its characters here.")).toBeNull();
    expect(screen.queryByText(/No project picked/)).toBeNull();
    expect(await screen.findByText("This project has no characters.")).toBeTruthy();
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

describe("Projects feedback (Jakub, 14 Dec)", () => {
  const ready = (id: string, name: string, ago = 0): Project => ({ id, name, lengthMs: 600_000, editedMs: Date.now() - ago, state: "ready", percent: null });
  async function withRows(...rows: Project[]) {
    const d = desktop();
    d.projects.rows = rows;
    render(<App platform={d.platform} />);
    await screen.findByText(rows[0].name, { selector: "[data-name]" });
    return d;
  }

  it("\"Edit button is still not working\": Edit opens the project with its video, and the title bar names it", async () => {
    const d = await withRows(ready("a", "Space Pirates"));
    const edit = within(row("Space Pirates")).getByRole("button", { name: "Edit Space Pirates" }) as HTMLButtonElement;
    expect(edit.disabled).toBe(false);
    fireEvent.click(edit);
    const video = (await screen.findByLabelText("Space Pirates video")) as HTMLVideoElement;
    // With a fresh-load stamp since B1.
    expect(video.getAttribute("src")).toMatch(/^asset:\/\/localhost\/a\/proxy.mp4\?v=/);
    expect(screen.getByRole("region", { name: "Characters and lines" })).toBeTruthy();
    expect(document.querySelector(".titlebar-title")?.textContent).toBe("Space Pirates");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "Projects" })).toBeTruthy();
    expect(d.projects.removed).toEqual([]);
  });

  it("\"I'm not able to edit project's name\": renamed from the row menu; the editor asks before leaving unsaved changes", async () => {
    await withRows(ready("a", "Space Pirates"));
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "Edit Space Pirates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add character" }));
    expect(screen.getByText("Not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    expect(screen.getByRole("alertdialog", { name: "Leave without saving?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(document.querySelector(".titlebar-title")?.textContent).toBe("Space Pirates");
  });

  it("Rename from the row menu", async () => {
    const d = await withRows(ready("a", "Space Pirates"));
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "More for Space Pirates" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const dialog = screen.getByRole("dialog", { name: "Rename Space Pirates" });
    const field = within(dialog).getByLabelText("Name");
    fireEvent.change(field, { target: { value: "Pilot" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Rename" }));
    expect(await screen.findByText("Pilot", { selector: "[data-name]" })).toBeTruthy();
    expect(d.projects.rows[0].name).toBe("Pilot");
  });

  it("\"context menu for every project\": right-click and More list Edit, Rename, Play, Reveal in File Explorer, a divider, then Delete", async () => {
    const d = await withRows(ready("a", "Space Pirates"), { ...ready("b", "Cut copy", 1000), state: "unfinished", lengthMs: null });
    fireEvent.contextMenu(row("Space Pirates"), { clientX: 300, clientY: 200 });
    const menu = screen.getByRole("menu", { name: "Space Pirates actions" });
    expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Edit", "Rename", "Play", "Regenerate", "Export project", "Reveal in File Explorer", "Delete"]);
    // Jakub, 20 Dec 21:05: "Delete should always be last after splitter".
    expect(order(menu)).toEqual(["Edit", "Rename", "Play", "Regenerate", "Export project", "Reveal in File Explorer", "|", "Delete"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Reveal in File Explorer" }));
    await waitFor(() => expect(d.projects.revealed).toEqual(["a"]));
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(within(row("Cut copy")).getByRole("button", { name: "More for Cut copy" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Rename", "Try again", "Reveal in File Explorer", "Delete"]);
    expect(order(screen.getByRole("menu"))).toEqual(["Rename", "Try again", "Reveal in File Explorer", "|", "Delete"]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.contextMenu(row("Space Pirates"), { clientX: 300, clientY: 200 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Play" }));
    // Play opens with the project kept; the party starts from the Host card (DUB-36).
    expect(d.host.starts).toBe(0);
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    expect(d.host.starts).toBe(1);
  });

  it("\"Delete button is missing\": every finished row has Delete, which asks first", async () => {
    const d = await withRows(ready("a", "Space Pirates"));
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "Delete Space Pirates" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete “Space Pirates”?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(d.projects.removed).toEqual([]);
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "Delete Space Pirates" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(d.projects.removed).toEqual(["a"]));
  });

  // Jakub, 25 Dec (DUB-141).
  it("\"right click on a project instead of host a game it should say play\": right-click and More say Play, never Host party", async () => {
    await withRows(ready("a", "Space Pirates"));
    const open = [
      () => fireEvent.contextMenu(row("Space Pirates")),
      () => fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "More for Space Pirates" })),
    ];
    for (const o of open) {
      o();
      const menu = within(screen.getByRole("menu"));
      expect(menu.getAllByRole("menuitem", { name: "Play" })).toHaveLength(1);
      expect(menu.queryByRole("menuitem", { name: /host/i })).toBeNull();
      fireEvent.keyDown(window, { key: "Escape" });
    }
  });

  // Was people instead of a microphone ("I dont like the Host party button icon"), until the item became Play (DUB-141).
  it("\"the icon should also be the play icon (the gamepad)\": right-click and More show the sidebar's icon on Play (Jakub, 25 Dec)", async () => {
    await withRows(ready("a", "Space Pirates"));
    const icon = (e: HTMLElement) => e.querySelector("svg")?.getAttribute("data-icon");
    expect(icon(screen.getByRole("link", { name: "Play" }))).toBe("play-tab");
    fireEvent.contextMenu(row("Space Pirates"));
    expect(icon(screen.getByRole("menuitem", { name: "Play" }))).toBe("play-tab");
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "More for Space Pirates" }));
    expect(icon(screen.getByRole("menuitem", { name: "Play" }))).toBe("play-tab");
  });

  it("\"New project immediately forces you to import file\": it opens a dialog that explains, and the picker waits for Select from files (was Choose video)", async () => {
    const d = await projects();
    let asked = 0;
    const real = d.picker.video.bind(d.picker);
    d.picker.video = () => { asked++; return real(); };
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(asked).toBe(0);
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(d.projects.created).toEqual([]);

    await newProject("Space Pirates, episode 4");
    expect(asked).toBe(1);
    expect(await screen.findByText("Space Pirates, episode 4", { selector: "[data-name]" })).toBeTruthy();
    expect(d.projects.names).toEqual(["Space Pirates, episode 4"]);
  });
});

describe("Projects feedback, round 2 (Jakub, 14 Dec)", () => {
  const ready = (id: string, name: string): Project => ({ id, name, lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null });
  async function withRows(...rows: Project[]) {
    const d = desktop();
    d.projects.rows = rows;
    render(<App platform={d.platform} />);
    await screen.findByText(rows[0].name, { selector: "[data-name]" });
    return d;
  }

  it("\"Remove labels from the buttons\" and \"Remove host party button\": row buttons are icons with names, Play only in the menu", async () => {
    await withRows(ready("a", "Space Pirates"), { ...ready("b", "Cut"), state: "unfinished", lengthMs: null });
    for (const name of ["Space Pirates", "Cut"]) {
      for (const b of within(row(name)).getAllByRole("button")) {
        expect(b.textContent).toBe("");
        expect(b.getAttribute("aria-label")).toBeTruthy();
        expect(b.getAttribute("title")).toBeTruthy();
      }
    }
    expect(within(row("Space Pirates")).queryByRole("button", { name: /Host party|Play/ })).toBeNull();
    fireEvent.contextMenu(row("Space Pirates"));
    expect(screen.getByRole("menuitem", { name: "Play" })).toBeTruthy();
  });

  it("\"Change host party icon on the left\": the sidebar's Play has its own icon, not people (DUB-81: a game controller)", async () => {
    await withRows(ready("a", "Space Pirates"));
    expect(screen.getByRole("link", { name: "Play" }).querySelector("svg")?.getAttribute("data-icon")).toBe("play-tab");
  });

  it("\"Reveal in file explorer should not exist in lines editor\"", async () => {
    await withRows(ready("a", "Space Pirates"));
    fireEvent.click(within(row("Space Pirates")).getByRole("button", { name: "Edit Space Pirates" }));
    await screen.findByLabelText("Space Pirates video");
    expect(screen.queryByText(/Reveal in File Explorer/)).toBeNull();
  });

  it("New project: no description, Name before Video, and an empty name takes the video's", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(dialog.querySelector("p")).toBeNull();
    const name = within(dialog).getByLabelText("Name");
    const video = within(dialog).getByRole("button", { name: "Select from files" });
    expect(name.compareDocumentPosition(video) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(name);
    fireEvent.click(video);
    await within(dialog).findByPlaceholderText("space-pirates-ep4");
    await create(dialog);
    expect(await screen.findByText("space-pirates-ep4", { selector: "[data-name]" })).toBeTruthy();
    expect(d.projects.names).toEqual([undefined]);
  });

  it("New project: a video dragged in from File Explorer is taken; anything else is refused", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(within(dialog).getByText("Drop a video here")).toBeTruthy();
    act(() => d.picker.drag({ kind: "over" }));
    expect(dialog.querySelector(".drop")?.hasAttribute("data-over")).toBe(true);
    act(() => d.picker.drag({ kind: "drop", paths: ["C:\\docs\\notes.txt"] }));
    expect(within(dialog).getByRole("alert").textContent).toContain("“notes.txt” isn't a video");
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => d.picker.drag({ kind: "drop", paths: ["D:\\Films\\Pilot.MOV"] }));
    expect(dialog.querySelector(".drop")?.hasAttribute("data-over")).toBe(false);
    expect(await within(dialog).findByPlaceholderText("Pilot")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Pilot, take 2" } });
    await waitFor(() => expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false));
    await create(dialog);
    await waitFor(() => expect(d.projects.created).toEqual(["D:\\Films\\Pilot.MOV"]));
    expect(d.projects.names).toEqual(["Pilot, take 2"]);
  });

  it("the drop zone's highlight uses the primary colour (stylesheet rule)", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.drop\[data-over\]\{[^}]*border-color:var\(--accent\)/);
  });
});

describe("Settings Storage (DUB-6 AC7)", () => {
  it("shows the projects folder and Change picks a new one", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await openSettings("Storage");
    expect(await screen.findByText(d.projects.where)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change Projects folder" }));
    expect(await screen.findByText("D:\\Dubbing")).toBeTruthy();
    expect(screen.getByText("Projects folder successfully changed.").closest("footer [role=status]")).toBeTruthy();
  });
});

describe("formats", () => {
  it("length", () => {
    expect([length(0), length(192_000), length(1_325_000), length(3_725_000), length(null)]).toEqual(["0:00", "3:12", "22:05", "1:02:05", ""]);
  });
  it("edited: the same date and time as Dubbed videos (DUB-51)", () => {
    expect(dateTime(NOW - 10_000)).toBe("14 Dec 2026, 14:59");
    expect(dateTime(new Date(2025, 10, 28, 9, 5).getTime())).toBe("28 Nov 2025, 09:05");
  });
  it("the progress bar uses the primary colour", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/progress\{[^}]*accent-color:var\(--accent\)/);
  });
});

describe("Projects feedback, round 4 (Jakub, 14 Dec)", () => {
  const appCss = () => readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

  it("\"When someone picks the video make a little preview … with option to replace it\"", async () => {
    const d = await projects();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByRole("button", { name: "Change video" });
    const box = dialog.querySelector(".picked") as HTMLElement;
    expect(box.querySelector("img")?.getAttribute("src")).toBe("asset://localhost/preview.jpg");
    expect(within(box).getByText("22:05")).toBeTruthy();
    expect(within(dialog).getByPlaceholderText("space-pirates-ep4")).toBeTruthy();
    expect(d.projects.previewed).toEqual(["C:\\videos\\space-pirates-ep4.mkv"]);
  });

  it("\"keeping the same size\": the drop zone has one height and every preview one shape (stylesheet rule)", () => {
    expect(appCss()).toMatch(/\n\.drop\{[^}]*height:200px/);
    expect(appCss()).toMatch(/\.picked-pic\{[^}]*aspect-ratio:16\/9/);
  });

  it("\"Do not allow for picking other formats than the one you can actually use\": a file the app can't read is refused", async () => {
    const d = await projects();
    d.picker.next = "C:\\videos\\unreadable.mp4";
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Failed to open “unreadable.mp4” because its format can't be read. Pick another video.");
    expect((within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("\"When loading video there should be indication on the image\", with its status and the percentage on the left", async () => {
    const d = await projects();
    await newProject();
    act(() => void d.projects.update("p1", { percent: 30 }));
    const r = row("space-pirates-ep4");
    expect(r.querySelector(".thumb-box[data-loading] .thumb-spin")).toBeTruthy();
    expect(within(r).getByText("Copying files…")).toBeTruthy();
    const bar = r.querySelector("progress")!.closest(".cell-busy")!;
    expect(bar.firstElementChild?.textContent).toBe("30%");
    act(() => void d.projects.update("p1", { state: "ready", percent: null, lengthMs: 1_325_000 }));
    expect(row("space-pirates-ep4").querySelector(".thumb-spin")).toBeNull();
  });

  it("\"When video loads there is no preview (its grey until i refresh the list)\": the picture is asked for again when the state changes", async () => {
    const d = await projects();
    await newProject();
    const asked: string[] = [];
    const real = d.projects.pictureUrl.bind(d.projects);
    let ok = false;
    d.projects.pictureUrl = async (id: string) => { asked.push(id); if (!ok) throw "Not ready"; return real(id); };
    act(() => void d.projects.update("p1", { state: "finding", step: "words", percent: 0, lengthMs: 1_325_000 }));
    await waitFor(() => expect(asked.length).toBe(1));
    ok = true;
    act(() => void d.projects.update("p1", { state: "ready", step: null, percent: null }));
    await waitFor(() => expect(row("space-pirates-ep4").querySelector("img.thumb")).toBeTruthy());
  });

  it("the model download: the bar with its percentage, and Stop", async () => {
    const d = desktop();
    d.speech.ready = false;
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Download models" }));
    act(() => d.speech.step(28));
    const bar = within(dialog).getByRole("progressbar").parentElement!;
    expect(bar.querySelector("[data-percent]")!.textContent).toBe("28%");
    const stop = within(dialog).getByRole("button", { name: "Stop the download" });
    expect(stop.textContent).toBe("Stop");
    fireEvent.click(stop);
    expect(d.speech.stopped).toBe(1);
  });
});

describe("Feedback, 15 Dec afternoon (Jakub)", () => {
  it("\"make notifications on status bar disappear after certain amount of time\"", async () => {
    const d = await projects();
    d.picker.next = "C:\\docs\\notes.mp4";
    await newProject();
    await screen.findByText("notes");
    act(() => void d.projects.update("p1", { state: "unreadable", percent: null }));
    fireEvent.click(within(row("notes")).getByRole("button", { name: "Delete notes" }));
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Delete “notes”?" })).getByRole("button", { name: "Delete project" }));
    expect((await screen.findByText("“notes” successfully deleted.")).closest(".message")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("“notes” successfully deleted.")).toBeNull(), { timeout: 5000 });
  }, 10000);

  it("every status bar uses the fading message", () => {
    for (const f of ["projects/ProjectsView.tsx", "projects/EditorScreen.tsx", "settings/SettingsView.tsx"]) {
      const src = readFileSync(resolve(__dirname, "../../client/ui/src/features", f), "utf8");
      expect(src, f).toMatch(/\[status, setStatus(, \w+)?\] = useNote\(\)/);
    }
  });
});

describe("Lobby (tester, 15 Dec)", () => {
  it("\"Waited in lobby for ages and nothing happens, supposedly it is finding the lines\": the lobby shows the project's characters and says what isn't built yet", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "a", name: "Space Pirates, episode 3", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = {
      characters: [{ id: "v", name: "Vela", colour: "#4F8EF7" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
      lines: [
        { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" },
        { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" },
        { id: "3", character: "b", startMs: 4000, endMs: 5000, text: "No" },
      ],
    };
    // Dubbing alone needs somewhere to keep takes and a mic (DUB-11).
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    fireEvent.contextMenu(await waitFor(() => row("Space Pirates, episode 3")));
    fireEvent.click(screen.getByRole("menuitem", { name: "Play" }));
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    // The host plays everyone until players join.
    act(() => d.host.emit({ status: "open", code: "TCT-552" }));
    const vela = await waitFor(() => { const e = document.querySelector('[data-character="Vela"]') as HTMLElement; expect(e).toBeTruthy(); return e; });
    expect(vela.textContent).toContain("2");
    expect((document.querySelector('[data-character="Bolt"]') as HTMLElement).textContent).toContain("1");
    expect(screen.queryByText(/finds the lines/)).toBeNull();
    // DUB-11: dubbing works now, so the lobby no longer says recording is missing; the host takes both parts (DUB-36).
    act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" } }, { id: "b", part: { kind: "host" } }] }));
    expect(screen.queryByText("Recording isn't built yet, so dubbing can't start.")).toBeNull();
    expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Settings: the model (Jakub, 16 Dec)", () => {
  it("\"You should be able to remove downloaded model from settings\": Remove asks, then it can be downloaded again", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await openSettings("Models");
    const box = (await screen.findByRole("button", { name: "Remove models" })).closest("[data-speech-model]") as HTMLElement;
    fireEvent.click(within(box).getByRole("button", { name: "Remove models" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove the models?" });
    expect(ask.textContent).toContain("It frees 910 MB. New projects can't be made until you download them again.");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove models" }));
    expect(await within(box).findByRole("button", { name: "Download models" })).toBeTruthy();
    expect(d.speech.removed).toBe(1);
  });
});

// Was "Settings: choosing the model" (Jakub, 16 Dec: several models with a short description, and your own file).
// Changed by Jakub, 20 Dec 18:12: "I think we should allow only the largest model tbh. The other ones makes no sense
// (we just press download and it should download all of them from our repo)".
describe("Settings: the models (Jakub, 20 Dec)", () => {
  async function settings(ready = true) {
    const d = desktop();
    d.speech.ready = ready;
    render(<App platform={d.platform} />);
    const group = await openSettings("Models");
    await within(group).findByText("Whisper Large v3 Turbo");
    return { d, group };
  }

  // Jakub, 20 Dec 18:35: "only 2 models are mentioned but you said there were 5. Can you mention all of them then?"
  // 20:09, on a screenshot with "Lines recognition" and "Voice split" struck out: "apply this changes".
  it("names all five models in one list with no headings between, each with its size and what it does, and the size of all", async () => {
    const { group } = await settings();
    const rows = [...group.querySelectorAll(".models > *")] as HTMLElement[];
    expect(rows.map((r) => r.querySelector(".grow > .row")?.textContent ?? `# ${r.textContent}`)).toEqual([
      // 20:11: "sort the models from largest to smallest (memory usage)".
      "Whisper Large v3 Turbo574 MB", "MossFormer2232 MB", "UVR MDX-Net67 MB", "CAM++30 MB", "Pyannote Segmentation 3.07 MB",
      "# All models are ready910 MBRemove",
    ]);
    expect(within(group).queryByText("Lines recognition")).toBeNull();
    expect(within(group).queryByText("Voice split")).toBeNull();
    expect(rows.at(-1)!.textContent).toContain("910 MB");
    expect([...group.querySelectorAll("[data-file]")].every((r) => (r.querySelector(".model-about")?.textContent ?? "").length > 20)).toBe(true);
  });

  it("the sizes shown are the files' own, and add up to the download", async () => {
    const core = readFileSync(resolve(__dirname, "../../client/core/src/speech.rs"), "utf8");
    const bytes = [...core.matchAll(/^        bytes: ([\d_]+),/gm)].map((m) => Number(m[1].replaceAll("_", "")));
    const { MODELS } = await import("../../client/ui/src/features/speech/SpeechModel");
    const shown = MODELS.map(([, , b]) => b);
    expect(shown).toEqual([...bytes].sort((a, b) => b - a));
    expect(new FakeSpeech().bytes).toBe(shown.reduce((a, b) => a + b, 0));
  });

  it("says Downloading while it downloads, not Not downloaded", async () => {
    const { d, group } = await settings(false);
    fireEvent.click(within(group).getByRole("button", { name: "Download models" }));
    await waitFor(() => expect(d.speech.running()).toBeTruthy());
    expect(within(group).getByText("Downloading models")).toBeTruthy();
    expect(within(group).queryByText("No models yet")).toBeNull();
    expect(within(group).queryByText("Not downloaded")).toBeNull();
  });

  it("only the largest lines model: nothing to choose from and no file to add", async () => {
    const { group } = await settings();
    expect(within(group).queryByRole("radio")).toBeNull();
    expect(group.textContent).not.toMatch(/Whisper Small|Whisper Base/);
    expect(screen.queryByRole("button", { name: "Add a model file" })).toBeNull();
  });

  it("one Download gets all of them, and says how much is left", async () => {
    const { d, group } = await settings(false);
    expect(within(group).getByText("No models yet")).toBeTruthy();
    expect(within(group).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Download models"]);
    fireEvent.click(within(group).getByRole("button", { name: "Download models" }));
    await waitFor(() => expect(d.speech.downloads).toBe(1));
    await act(async () => d.speech.finish());
    expect(await within(group).findByRole("button", { name: "Remove models" })).toBeTruthy();
  });

  it("shows the list alone, with no line above it about what the models are for", async () => {
    const { group } = await settings(false);
    // Jakub, 20 Dec 20:06, on "Required to create your own projects. ...": "remove this thing too". The wizard keeps it.
    expect(within(group).queryByText(/Required to create your own projects/)).toBeNull();
    // Jakub, 20 Dec 18:36: "Remove the "Needed to make your ..." label".
    expect(within(group).queryByText(/Needed to make your/)).toBeNull();
  });

  // Jakub, 20 Dec 18:36: "show which one is ready".
  const pills = (group: HTMLElement) => [...group.querySelectorAll("[data-file]")].map((r) => [r.getAttribute("data-file"), r.querySelector("[data-status]")!.textContent, r.querySelector("[data-status]")!.getAttribute("data-status")]);
  // 20:15: "the downloading label in models updates all of them at once. I thought it would update it live (either
  // percentage of each or update to ready once it downloads".
  // 20:19: "why arent they downloading asynchronously???"
  it("each model says whether it's Ready or Not downloaded, and while downloading its own percent, then Ready, each on its own", async () => {
    const d = desktop();
    d.speech.none();
    // The lines models are here from before; the voice split isn't.
    d.speech.missing = ["UVR-MDX-NET-Voc_FT.onnx", "mossformer2_ss_16k.onnx"];
    d.speech.left = 262_200_482;
    render(<App platform={d.platform} />);
    const group = await openSettings("Models");
    await within(group).findByText("Some models are missing");
    expect(pills(group)).toEqual([
      ["Whisper Large v3 Turbo", "Ready", "ready"], ["MossFormer2", "Not downloaded", "missing"], ["UVR MDX-Net", "Not downloaded", "missing"],
      ["CAM++", "Ready", "ready"], ["Pyannote Segmentation 3.0", "Ready", "ready"],
    ]);
    fireEvent.click(within(group).getByRole("button", { name: "Download models" }));
    await waitFor(() => expect(pills(group).map((p) => p[1])).toEqual(["Ready", "Downloading 0%", "Downloading 0%", "Ready", "Ready"]));
    // Both are on their way at once, each at its own percent.
    await act(async () => d.speech.step(12, { "mossformer2_ss_16k.onnx": 8, "UVR-MDX-NET-Voc_FT.onnx": 44 }));
    await waitFor(() => expect(pills(group)).toEqual([
      ["Whisper Large v3 Turbo", "Ready", "ready"], ["MossFormer2", "Downloading 8%", "downloading"], ["UVR MDX-Net", "Downloading 44%", "downloading"],
      ["CAM++", "Ready", "ready"], ["Pyannote Segmentation 3.0", "Ready", "ready"],
    ]));
    // The small file is whole: it's Ready while the other is still on its way.
    d.speech.missing = ["mossformer2_ss_16k.onnx"];
    await act(async () => d.speech.step(50, { "mossformer2_ss_16k.onnx": 43, "UVR-MDX-NET-Voc_FT.onnx": 100 }));
    await waitFor(() => expect(pills(group).map((p) => p[1])).toEqual(["Ready", "Downloading 43%", "Ready", "Ready", "Ready"]));
    await act(async () => d.speech.finish());
    await waitFor(() => expect(pills(group).map((p) => p[1])).toEqual(["Ready", "Ready", "Ready", "Ready", "Ready"]));
  });

  it("the statuses are coloured from the tokens", () => {
    render(<><Status is="ready" /><Status is="downloading" /></>);
    expect([...document.querySelectorAll<HTMLElement>("[data-status]")].map((s) => s.style.color)).toEqual(["var(--ok)", "var(--link)"]);
  });
});

// Jakub, 17 Dec 14:57: "When the lines are being generated, the x/delete/... buttons are missaligned with the rest".
describe("A project being worked on keeps its buttons in line (DUB-29)", () => {
  it("its progress takes the Edited column too, so the buttons keep their place", async () => {
    const d = await projects();
    await newProject();
    act(() => void d.projects.update("p1", { state: "finding", step: "words", percent: 33, lengthMs: 247_000 }));
    const r = await waitFor(() => { const x = row("space-pirates-ep4"); expect(x.querySelector("[data-percent]")).toBeTruthy(); return x; });
    const cells = [...r.children] as HTMLElement[];
    // Size came before Edited in DUB-51, so the progress is one column further on.
    expect(cells).toHaveLength(6);
    expect(cells[5].style.gridColumn).toBe("-3 / -1");
    expect(cells[5].querySelector("[data-percent]")!.parentElement!.className).toBe("cell-busy");
    expect(readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8")).toMatch(/\.cell-busy\{[^}]*min-width:0/);
  });

  it("the row's buttons never squeeze", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\n\.tp\{[^}]*width:28px[^}]*flex-shrink:0/);
  });
});

// Jakub, 17 Dec 15:09: "the stop button doesn't do anything when generating lines (at least not immediately, so it looks
// like a bug. it should show stopping state or something)" and "when making playback copy the progress bar should not span
// the edit/stop column because it looks weird when it jumps from one width to another".
describe("Stopping, and a steady progress bar (DUB-29)", () => {
  it("Stop shows Stopping… at once, until the work has stopped", async () => {
    const d = await projects();
    await newProject();
    let finish = () => {};
    d.projects.stop = (id: string) => new Promise<void>((done) => { finish = () => { d.projects.update(id, { state: "unfinished", percent: null, error: "Stopped" }); done(); }; });
    act(() => void d.projects.update("p1", { state: "finding", step: "words", percent: 33, lengthMs: 247_000 }));
    const stop = await screen.findByRole("button", { name: "Stop space-pirates-ep4" }) as HTMLButtonElement;
    fireEvent.click(stop);
    await waitFor(() => expect(row("space-pirates-ep4").textContent).toContain("Stopping…"));
    expect(stop.disabled).toBe(true);
    fireEvent.click(within(row("space-pirates-ep4")).getByRole("button", { name: "More for space-pirates-ep4" }));
    expect((screen.getByRole("menuitem", { name: "Stopping…" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await act(async () => finish());
    await waitFor(() => expect(row("space-pirates-ep4").textContent).toContain("Unfinished, try again"));
    expect(row("space-pirates-ep4").textContent).not.toContain("Stopping…");
  });

  // Since 21 Dec 19:48 (DUB-68) Stop itself is there while files are copied, not just its place.
  it("making the playback copy has the Stop button too, so the bar doesn't change width", async () => {
    const d = await projects();
    await newProject();
    const slots = () => {
      const cell = row("space-pirates-ep4").children[5] as HTMLElement;
      return [...cell.children].map((c) => c.getAttribute("aria-label")?.split(" ")[0] ?? (c.querySelector("progress") ? "bar" : null));
    };
    act(() => void d.projects.update("p1", { state: "copying", step: null, percent: 10, lengthMs: 247_000 }));
    await waitFor(() => expect(slots()).toEqual(["bar", "Stop", "Delete", "More"]));
    act(() => void d.projects.update("p1", { state: "finding", step: "words", percent: 33 }));
    await waitFor(() => expect(slots()).toEqual(["bar", "Stop", "Delete", "More"]));
  });
});

// Jakub, 17 Dec 15:11: "name column in Projects should be resizable" and "columns that contain number should be
// justified to right, columns with string to left and time(lenth) - center".
describe("The Projects table's columns (DUB-29)", () => {
  const head = () => screen.getByText("Name", { selector: ".th span" }).closest(".th") as HTMLElement;

  it("the Name column can be made wider or narrower, and keeps its width", async () => {
    localStorage.clear();
    await projects();
    await newProject();
    await screen.findByText("space-pirates-ep4");
    const bar = screen.getByRole("separator", { name: "Resize the Name column" });
    expect(head().style.gridTemplateColumns.startsWith("minmax(160px, 1fr)")).toBe(true);
    (bar.parentElement as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 300, top: 0, bottom: 20, width: 300, height: 20, x: 0, y: 0, toJSON() {} });
    fireEvent(bar, new MouseEvent("pointerdown", { bubbles: true, clientX: 300 }));
    fireEvent(bar, new MouseEvent("pointermove", { bubbles: true, clientX: 420 }));
    fireEvent(bar, new MouseEvent("pointerup", { bubbles: true, clientX: 420 }));
    expect(head().style.gridTemplateColumns).toMatch(/^minmax\(160px, 420px\) /);
    expect(row("space-pirates-ep4").style.gridTemplateColumns).toBe(head().style.gridTemplateColumns);
    (bar.parentElement as HTMLElement).getBoundingClientRect = () => ({ left: 0, right: 420, top: 0, bottom: 20, width: 420, height: 20, x: 0, y: 0, toJSON() {} });
    fireEvent.keyDown(bar, { key: "ArrowLeft" });
    expect(head().style.gridTemplateColumns.startsWith("minmax(160px, 404px) ")).toBe(true);
    cleanup();
    await projects();
    expect(head().style.gridTemplateColumns.startsWith("minmax(160px, 404px) ")).toBe(true);
  });

  // Changed by DUB-33 (Jakub, 17 Dec 23:54): timestamps go in the middle too, and the alignment is a class
  // (.c-num / .c-mid) every table shares.
  it("numbers sit right, words left, the length and the date in the middle", async () => {
    await projects();
    await newProject();
    await screen.findByText("space-pirates-ep4");
    const align = (cells: Element[]) => cells.slice(0, 6).map((c) => (c.classList.contains("c-num") ? "right" : c.classList.contains("c-mid") ? "center" : "left"));
    expect(align([...head().children])).toEqual(["left", "right", "right", "center", "right", "center"]);
    // The row is still copying, so its progress takes the Edited column (table-alignment.test.tsx checks a ready row).
    expect(align([...row("space-pirates-ep4").children]).slice(0, 5)).toEqual(["left", "right", "right", "center", "right"]);
  });
});
