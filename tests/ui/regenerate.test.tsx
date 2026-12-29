// DUB-102. Jakub, 23 Dec: "when saving let the user decide if he wants to regenerate the voices now too. This is very
// annoying when we do save and the voices regenerate automatically and it takes long." Projects that need it are marked
// and can't be used; right-click has Regenerate. docs/tasks/regenerate/design.md.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { LobbyScreen } from "../../client/ui/src/features/lobby/LobbyScreen";
import type { LobbyView, Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [
    { id: "a", character: "v", startMs: 2_000, endMs: 4_000, text: "Early." },
    { id: "b", character: "v", startMs: 8_000, endMs: 9_000, text: "Later." },
  ],
};
const ASK = { name: "Regenerate the voices" };
const ask = () => screen.queryByRole("dialog", ASK);
const press = (name: string, box: HTMLElement = document.body) => fireEvent.click(within(box).getByRole("button", { name }));
const status = () => document.querySelector(".footer-status")!.textContent ?? "";

function start(change: Partial<Project> = {}) {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null, characters: 1, lines: 2, ...change }];
  d.projects.scripts.p = structuredClone(SCRIPT);
  d.projects.staleOnSave = true;
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
  return d;
}
const row = async () => (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
// The row listens once its effect has run, which can be just after it's on screen (failed on Windows CI, 29 Dec).
const listening = (d: ReturnType<typeof start>) => waitFor(() => expect(d.projects.progressed.p?.length).toBeGreaterThan(0));
async function editor(change: Partial<Project> = {}) {
  const d = start(change);
  press("Edit Pilot", await row());
  await waitFor(() => expect(within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option")).toHaveLength(2));
  await waitFor(() => expect(d.projects.voicesAsked).toBeGreaterThan(0));
  // It asks once it knows the models are here.
  if (change.needsVoices) await screen.findByRole("dialog", ASK);
  return d;
}
const pickFirst = () => fireEvent.click(within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option")[0]);
function moveLine() {
  pickFirst();
  const into = document.getElementById("ln-in") as HTMLInputElement;
  fireEvent.change(into, { target: { value: "1.5" } });
  fireEvent.keyDown(into, { key: "Enter" });
}
/** Marks 5 s to 7 s on the timeline to be cut out. */
function deletePart() {
  const track = document.querySelector("[data-original]") as HTMLElement;
  track.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
  const at = (type: string, s: number) => fireEvent(track, new MouseEvent(type, { bubbles: true, clientX: s * 40, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
  at("pointerdown", 5); at("pointermove", 7); at("pointerup", 7);
  fireEvent.keyDown(document.body, { key: "Delete" });
}
const toProjects = () => fireEvent.click(within(screen.getByRole("navigation")).getByRole("link", { name: "Projects" }));
async function menu() {
  fireEvent.contextMenu(await row());
  return screen.getByRole("menu", { name: "Pilot actions" });
}
async function regenerate(what: string) {
  fireEvent.click(within(await menu()).getByRole("menuitem", { name: "Regenerate" }));
  fireEvent.click(screen.getByRole("menuitem", { name: what }));
}

afterEach(cleanup);

describe("Saving lines doesn't make the voices", () => {
  // Jakub, 24 Dec: "it should only pop up when you open the project and in a list."
  it("a Save that moved a line only offers the button, and makes nothing until it's pressed", async () => {
    const d = await editor();
    expect(ask()).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerate voices" })).toBeNull();
    moveLine();
    press("Save");
    // The button in the bottom bar, while it's needed.
    await screen.findByRole("button", { name: "Regenerate voices" });
    expect(d.projects.saved).toHaveLength(1);
    expect(ask()).toBeNull();
    expect(d.projects.madeVoices).toEqual([]);
    expect(status()).toContain("Voices out of date");
    press("Regenerate voices");
    expect(d.projects.madeVoices).toEqual(["p"]);
    act(() => d.projects.voicesAt("p", 40, "takes"));
    expect(within(screen.getByRole("alertdialog", { name: "Making the voices" })).getByText("40%")).toBeTruthy();
    await act(async () => d.projects.making!.done());
    expect([ask(), screen.queryByRole("alertdialog")]).toEqual([null, null]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Regenerate voices" })).toBeNull());
  });

  it("a Save that changed only a text doesn't ask", async () => {
    const d = await editor();
    pickFirst();
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Other words." } });
    press("Save");
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    await waitFor(() => expect(status()).toContain("Successfully saved."));
    expect(ask()).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerate voices" })).toBeNull();
  });

  // Jakub, 25 Dec 18:48: "just primary and regular box not warning... It should also not ask you to regenerate just state".
  it("is a plain window with a title that states, and the usual main button", async () => {
    await editor({ needsVoices: true });
    expect(ask()!.querySelector(".dialog-top [data-icon]")!.getAttribute("data-icon")).toBe("regenerate");
    expect(within(ask()!).getByRole("button", { name: "Regenerate voices" }).className).toBe("btn pri");
    expect(document.activeElement).toBe(within(ask()!).getByRole("button", { name: "Not now" }));
  });

  it("the button waits for unsaved changes, as the voices are made from the saved lines", async () => {
    await editor({ needsVoices: true });
    press("Not now", ask()!);
    moveLine();
    expect((screen.getByRole("button", { name: "Regenerate voices" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("when it fails it says why, and the voices are still out of date", async () => {
    const d = await editor({ needsVoices: true });
    press("Regenerate voices", ask()!);
    await act(async () => d.projects.making!.fail("@disk_full"));
    await waitFor(() => expect(status()).toContain("because your disk is full."));
    expect(screen.getByRole("button", { name: "Regenerate voices" })).toBeTruthy();
  });
});

describe("Only opening a project with voices out of date asks", () => {
  // Jakub, 24 Dec: "Do not show that popup when leaving the edition because it's very annoying."
  it.each([["the sidebar", toProjects], ["Back", () => fireEvent.click(screen.getByRole("button", { name: /^Back/ }))]])("leaving by %s doesn't ask, and the list keeps the mark", async (_, leave) => {
    const d = await editor({ needsVoices: true });
    press("Not now", ask()!);
    leave();
    expect(ask()).toBeNull();
    expect(within(await row()).getByText("Voices out of date, regenerate them")).toBeTruthy();
    expect(d.projects.madeVoices).toEqual([]);
  });

  // Jakub, 24 Dec: "when deleting a video and moved a line [...] i try to switch tab after i press save when the file is
  // being cut, I get a notification about saving the files."
  it("a moved line and a deleted part saved: switching tab while the video is cut asks nothing", async () => {
    const d = await editor();
    moveLine();
    deletePart();
    press("Save");
    press("Delete and save");
    await screen.findByText("Making the video without the cut parts");
    expect(d.projects.saved).toHaveLength(1);
    await waitFor(() => expect(status()).toContain("Voices out of date"));
    expect(status()).not.toContain("Not saved");
    toProjects();
    expect([ask(), screen.queryByRole("alertdialog")]).toEqual([null, null]);
    expect(await row()).toBeTruthy();
  });

  it("nor does the end of the cut, when you stay", async () => {
    const d = await editor();
    moveLine();
    deletePart();
    press("Save");
    press("Delete and save");
    await screen.findByText("Making the video without the cut parts");
    const asked = d.projects.voicesAsked;
    act(() => { d.projects.update("p", { state: "ready", percent: null, lengthMs: 30_000 }); });
    await waitFor(() => expect(d.projects.voicesAsked).toBeGreaterThan(asked));
    expect(await screen.findByRole("button", { name: "Regenerate voices" })).toBeTruthy();
    expect(ask()).toBeNull();
  });

  it("changes that aren't saved are still asked about, and nothing after that", async () => {
    await editor({ needsVoices: true });
    press("Not now", ask()!);
    moveLine();
    fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
    press("Discard changes", screen.getByRole("alertdialog", { name: "Leave without saving?" }));
    expect([ask(), screen.queryByRole("alertdialog")]).toEqual([null, null]);
    expect(await row()).toBeTruthy();
  });

  // Jakub, 24 Dec: "when the voices are regenerating and you start editing a project it first asks you to renegerate the
  // voices. That should not be the case. [...] when you enter it should immediately show the progress bar."
  // Edit is off in the list then; Back still leads here.
  it("opened with Back while they're being made: the progress bar at once, no question then or after, and the lines can't be edited", async () => {
    const d = await editor({ needsVoices: true });
    press("Not now", ask()!);
    toProjects();
    await regenerate("Voices");
    d.projects.voicingNow.p = { percent: 35, step: "split" };
    fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
    // No more news has come since it was opened.
    const box = await screen.findByRole("alertdialog", { name: "Making the voices" });
    expect(within(box).getByText("35%")).toBeTruthy();
    expect(box.parentElement!.className).toBe("ed-busy");
    // The models check has answered by now, and the question still doesn't come.
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(ask()).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerate voices" })).toBeNull();
    await act(async () => d.projects.making!.done());
    await waitFor(() => expect([ask(), screen.queryByRole("alertdialog")]).toEqual([null, null]));
    expect(ask()).toBeNull();
  });

  it("the list opened while they're being made shows how far at once", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null, needsVoices: true }];
    d.projects.voicingNow.p = { percent: 60, step: "split" };
    render(<App platform={d.platform} />);
    expect(await within(await row()).findByText("60%")).toBeTruthy();
  });
});

describe("A project with voices out of date can't be used", () => {
  it("it's marked in Projects, and Play is off", async () => {
    start({ needsVoices: true });
    expect((await row()).querySelector('[data-status="voices"]')).not.toBeNull();
    const m = await menu();
    expect((within(m).getByRole("menuitem", { name: "Play" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(m).getByRole("menuitem", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("the lobby lists it but it can't be picked, until its voices are made", async () => {
    const d = start({ needsVoices: true });
    await row();
    fireEvent.click(within(screen.getByRole("navigation")).getByRole("link", { name: "Play" }));
    press("Start singleplayer");
    await waitFor(() => expect((screen.getByLabelText("Project") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByLabelText("Project"));
    // Jakub, 26 Dec: "add a label that voices are out of date and disallow selecting of this project".
    const off = screen.getByRole("option", { name: /^Pilot/ }) as HTMLButtonElement;
    expect(off.disabled).toBe(true);
    expect(off.querySelector(".pill")!.textContent).toBe("Voices out of date");
    act(() => { d.projects.update("p", { needsVoices: false }); });
    fireEvent.click(screen.getByRole("option", { name: "Pilot" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(false));
    // "if one was select it, unselect it": edited meanwhile. Made again, it can be picked again, in the same lobby.
    act(() => { d.projects.update("p", { needsVoices: true }); });
    expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("Project").textContent).toBe("Pick a project");
    act(() => { d.projects.update("p", { needsVoices: false }); });
    expect(screen.getByLabelText("Project").textContent).toBe("Pick a project");
    fireEvent.click(screen.getByLabelText("Project"));
    fireEvent.click(screen.getByRole("option", { name: "Pilot" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(false));
  });

  describe("picked in a party", () => {
    const PILOT = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 1, state: "ready" as const, percent: null };
    async function lobby(view: Partial<LobbyView>, needsVoices: boolean) {
      const projects = new FakeProjects();
      projects.rows = [{ ...PILOT, needsVoices }];
      projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1_000, text: "Hi" }] };
      const [onProject, onCast] = [vi.fn(), vi.fn()];
      render(<LobbyScreen view={{ status: "open", code: "KXR-428", joinLink: null, players: [], ...view }} mode="online" name="Jakub" clipboard={{ write: async () => {} }} onClose={() => {}} onRemove={() => {}}
        projects={projects} project="p" onProject={onProject} onCast={onCast} onAssign={() => {}} />);
      await act(async () => {});
      return { projects, onProject, onCast };
    }

    it("it's unselected when the lobby opens, and the players' parts of it go", async () => {
      const { onProject, onCast } = await lobby({}, true);
      expect(onProject.mock.calls).toEqual([[null]]);
      expect(onCast.mock.calls).toEqual([[[]]]);
      expect(screen.queryByText("Vela")).toBeNull();
    });

    it("so is one that goes out of date while the lobby is open", async () => {
      const { projects, onProject, onCast } = await lobby({}, false);
      expect(onProject).not.toHaveBeenCalled();
      act(() => { projects.update("p", { needsVoices: true }); });
      expect(onProject.mock.calls).toEqual([[null]]);
      expect(onCast.mock.calls.at(-1)).toEqual([[]]);
    });

    it.each([{ recording: true }, { status: "reconnecting" as const }])("not in a game, or before it's known whether there is one (%o)", async (view) => {
      const { onProject, onCast } = await lobby(view, true);
      expect(onProject).not.toHaveBeenCalled();
      expect(onCast).not.toHaveBeenCalledWith([]);
    });
  });
});

// Jakub, 24 Dec: "block edit when its regenerating lines/voices. Also options like exporting should not be allowed then.
// They should be only allowed when the video is actually playable. regenerate option is disabled but the submenu still works."
describe("A project being regenerated can't be edited or used", () => {
  const off = (m: HTMLElement, name: string) => (within(m).getByRole("menuitem", { name }) as HTMLButtonElement).disabled;

  it("while its voices are made: Edit, Play and Export project are off, and double-click doesn't open it", async () => {
    const d = start();
    await regenerate("Voices");
    const edit = within(await row()).getByRole("button", { name: "Edit Pilot" }) as HTMLButtonElement;
    expect(edit.disabled).toBe(true);
    expect(edit.title).toBe("Edit it once its voices are made");
    fireEvent.doubleClick(await row());
    expect(screen.queryByRole("listbox", { name: "Lines" })).toBeNull();
    const m = await menu();
    for (const name of ["Edit", "Rename", "Play", "Regenerate", "Export project", "Delete"]) expect([name, off(m, name)]).toEqual([name, true]);
    // The open menu follows: once they're made, all of it works.
    await act(async () => d.projects.making!.done());
    for (const name of ["Edit", "Rename", "Play", "Regenerate", "Export project", "Delete"]) expect([name, off(m, name)]).toEqual([name, false]);
  });

  // Jakub, 24 Dec: "edit icon should go to the right side of that progress bar" (DUB-112).
  it("its progress bar comes before the buttons, so Edit stays beside Delete", async () => {
    const d = start();
    const buttons = ["Edit Pilot", "Delete Pilot", "More for Pilot"];
    const cell = (r: HTMLElement) => [...r.querySelector(".cell-act")!.children].map((c) => c.getAttribute("aria-label") ?? c.className);
    expect(cell(await row())).toEqual(buttons);
    await listening(d);
    act(() => d.projects.voicesAt("p", 0, "split"));
    // Its Stop is by the bar, as other work has it (DUB-153).
    expect(cell(await row())).toEqual(["cell-busy", "Stop Pilot", ...buttons]);
  });

  it("Edit, Play and Export project stay off at every step, until the voices are made", async () => {
    const d = start();
    act(() => d.projects.voicesAt("p", 0, "split"));
    const m = await menu();
    for (const [percent, step] of [[0, "split"], [50, "split"], [89, "takes"], [100, "takes"]] as const) {
      act(() => d.projects.voicesAt("p", percent, step));
      expect([percent, ...["Edit", "Play", "Export project"].map((n) => off(m, n))]).toEqual([percent, true, true, true]);
    }
  });

  // Jakub, 24 Dec: "delete button even though it's disabled, still gets highlighted" (DUB-112).
  it("the stylesheet: what's off doesn't highlight under the mouse", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\n\.mi\.danger:not\(:disabled\):is\(:hover,:focus-visible\)\{background:var\(--err-bg\)\}/);
    expect(css).not.toMatch(/\.mi\.danger:(hover|focus-visible)/);
    // Back and Forward in the title bar got lighter.
    expect(css).toMatch(/\n\.wc:disabled\{[^}]*background:transparent;color:var\(--text2\)/);
  });

  it("with its voices out of date it can be edited, but not hosted or exported", async () => {
    start({ needsVoices: true });
    const m = await menu();
    expect(["Edit", "Play", "Regenerate", "Export project"].map((n) => off(m, n))).toEqual([false, true, false, true]);
  });

  it("Regenerate's submenu doesn't open while it's off, and closes when it goes off", async () => {
    const d = start();
    const m = await menu();
    const item = within(m).getByRole("menuitem", { name: "Regenerate" });
    fireEvent.pointerEnter(item.parentElement!);
    expect(screen.getByRole("menu", { name: "Regenerate" })).toBeTruthy();
    act(() => d.projects.voicesAt("p", 10, "split"));
    expect(screen.queryByRole("menu", { name: "Regenerate" })).toBeNull();
    fireEvent.pointerEnter(item.parentElement!);
    expect(screen.queryByRole("menu", { name: "Regenerate" })).toBeNull();
  });

  it("an open menu loses Edit and Export project when its lines start being found again", async () => {
    const d = start();
    const m = await menu();
    act(() => { d.projects.update("p", { state: "finding", step: "sound", percent: 0 }); });
    for (const name of ["Edit", "Play", "Regenerate", "Export project"]) expect(within(m).queryByRole("menuitem", { name })).toBeNull();
  });

  it("Back doesn't open the editor either while its lines are found again", async () => {
    const d = await editor();
    toProjects();
    await row();
    act(() => { d.projects.update("p", { state: "finding", step: "sound", percent: 0 }); });
    fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByRole("listbox", { name: "Lines" })).toBeNull();
    expect(within(await row()).getByText("Reading the sound…")).toBeTruthy();
  });
});

describe("Right-click, Regenerate", () => {
  it("offers All, Characters and lines, and Voices", async () => {
    start();
    fireEvent.click(within(await menu()).getByRole("menuitem", { name: "Regenerate" }));
    expect(within(screen.getByRole("menu", { name: "Regenerate" })).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["All", "Characters and lines", "Voices"]);
  });

  it("Voices starts at once, shows how far, and can't be started twice", async () => {
    const d = start({ needsVoices: true });
    await regenerate("Voices");
    expect(d.projects.madeVoices).toEqual(["p"]);
    expect(within(await row()).getByText("0%")).toBeTruthy();
    expect((within(await menu()).getByRole("menuitem", { name: "Regenerate" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => d.projects.making!.fail("@disk_full"));
    expect(status()).toContain("because your disk is full.");
    expect(within(await row()).getByText("Voices out of date, regenerate them")).toBeTruthy();
  });

  it.each([["All", "Regenerate all", true], ["Characters and lines", "Regenerate lines", false]] as const)("%s opens its window first, and Cancel keeps the lines", async (what, yes, voices) => {
    const d = start();
    await regenerate(what);
    const box = screen.getByRole("dialog", { name: "Regenerate the lines of “Pilot”" });
    press("Cancel", box);
    expect(d.projects.foundAgain).toEqual([]);
    await regenerate(what);
    press(yes, screen.getByRole("dialog"));
    await waitFor(() => expect(d.projects.foundAgain).toEqual([{ id: "p", voices, hints: { characters: null, language: null } }]));
    expect(within(await row()).getByText("Reading the sound…")).toBeTruthy();
    expect(within(await row()).getByRole("button", { name: "Stop Pilot" })).toBeTruthy();
  });

  it("says why the lines can't be found again", async () => {
    const d = start();
    d.projects.failFindAgain = "Close the lobby first";
    await regenerate("All");
    await act(async () => press("Regenerate all"));
    expect(status()).toContain("Close the lobby first");
  });
});
