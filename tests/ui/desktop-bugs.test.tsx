// DUB-217, bugs B83 to B110 of the bug hunt of 1 January. Jakub, 1 Jan: "All obvious bugs can be listed at once and ill accept them in batches".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { placeAt } from "../../client/ui/src/components/onScreen";
import { ConfirmDialog } from "../../client/ui/src/components/ConfirmDialog";
import { Select } from "../../client/ui/src/components/Select";
import { undoKeys } from "../../client/ui/src/adapters/tauri/undoKeys";
import { setLanguage } from "../../client/ui/src/language";
import { TestMic } from "../../client/ui/src/features/player/TestMic";
import { browser, desktop, FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB, playDesktop } from "./fakes/platform";
import { card, hostParty, openPlay, startSolo } from "./fakes/play";
import { choose } from "./fakes/select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const open = async (name: string) => { fireEvent.click(await screen.findByRole("link", { name })); };
const key = (name: string, more = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
const project = (id: string, name: string) => ({ id, name, lengthMs: 600_000, editedMs: 5, state: "ready" as const, percent: null });
const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }] };

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); setLanguage("en"); localStorage.clear(); vi.useRealTimers(); });

/** Projects with these, and a game's other parts. */
function app(...names: string[]) {
  const d = playDesktop({ choice: "online" });
  const exporter = new FakeExport();
  d.projects.rows = names.map((n) => project(n.toLowerCase(), n));
  for (const n of names) d.projects.scripts[n.toLowerCase()] = SCRIPT;
  d.takes.lines = Object.fromEntries(names.map((n) => [n.toLowerCase(), SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }))]));
  const shown = render(<App platform={{ ...d.platform, exporter, language: { load: () => null, save: () => {}, system: () => ["en"] } }} />);
  return { ...d, exporter, ...shown };
}
const settings = async () => { await open("Settings"); return await screen.findByLabelText("Name") as HTMLInputElement; };
const nameIt = async (name: string) => fireEvent.change(await settings(), { target: { value: name } });

describe("Setup", () => {
  it("B83. has no Skip on your name the first time, nor while it can't be used", async () => {
    render(<App platform={desktop(null).platform} />);
    await screen.findByRole("heading", { name: "Profile" });
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    cleanup();
    render(<App platform={desktop().platform} />);
    await settings();
    fireEvent.click(button("Run setup again"));
    expect(button("Skip")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
  });

  it("B100. puts the keyboard in each step's first field, and arrows change the theme", async () => {
    render(<App platform={desktop(null).platform} />);
    await screen.findByRole("heading", { name: "Profile" });
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    fireEvent.click(button("Next"));
    const theme = (name: string) => screen.getByRole("radio", { name });
    expect(document.activeElement).toBe(theme("System"));
    key("ArrowRight");
    expect(document.activeElement).toBe(theme("Light"));
    expect(theme("Light").getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("radio").map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    key("ArrowLeft");
    key("ArrowUp");
    expect(theme("Dark").getAttribute("aria-checked")).toBe("true");
  });
});

describe("Settings", () => {
  it("B84. a language saved while leaving stays", async () => {
    app("Pilot");
    await settings();
    fireEvent.click(button("Appearance"));
    await choose(() => screen.getByLabelText("Language"), "pl");
    fireEvent.click(link("Projekty"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Zapisz" }));
    await screen.findByRole("heading", { level: 1, name: "Projekty" });
    expect(link("Ustawienia")).toBeTruthy();
  });

  it("B86. Run setup again asks about what isn't saved", async () => {
    const d = app("Pilot");
    await nameIt("Kuba");
    fireEvent.click(button("Run setup again"));
    const ask = screen.getByRole("alertdialog");
    expect(screen.queryByRole("heading", { name: "Set up Let's dub it!" })).toBeNull();
    fireEvent.click(within(ask).getByRole("button", { name: "Save" }));
    await screen.findByRole("heading", { name: "Set up Let's dub it!" });
    expect((await d.profile.load())!.name).toBe("Kuba");
  });

  it("B93. a new name is told to the lobby that is open, and another change isn't", async () => {
    const d = app("Pilot");
    await hostParty(d.host);
    await nameIt("Kuba");
    await act(async () => { fireEvent.click(button("Save")); });
    expect(d.host.renames).toEqual(["Kuba"]);
    fireEvent.click(button("Appearance"));
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    await act(async () => { fireEvent.click(button("Save")); });
    expect(d.host.renames).toEqual(["Kuba"]);
  });

  it("B99. Save keeps the keyboard until it moves on", async () => {
    app("Pilot");
    await nameIt("Kuba");
    button("Save").focus();
    await act(async () => { fireEvent.click(button("Save")); });
    expect(document.activeElement).toBe(button("Save"));
    expect(button("Save").disabled).toBe(false);
    expect(button("Save").getAttribute("aria-disabled")).toBe("true");
    act(() => button("Save").blur());
    expect(button("Save").disabled).toBe(true);
    expect(css).toMatch(/\.btn\[aria-disabled=true\]\{opacity:\.45\}/);
  });

  it("B110. About takes the keyboard, to scroll", async () => {
    app("Pilot");
    await settings();
    const area = () => document.querySelector<HTMLElement>(".set-open")!;
    expect(area().hasAttribute("tabindex")).toBe(false);
    fireEvent.click(button("About"));
    expect(area().tabIndex).toBe(0);
  });
});

describe("Dialogs and the keyboard", () => {
  function Box({ onNo = () => {} }: { onNo?: () => void }) {
    const [asking, ask] = useState(false);
    return <>
      <button onClick={() => ask(true)}>Delete it</button><a href="#x">Behind</a>
      {asking && <ConfirmDialog kind="delete" title="Sure?" yes="Yes" no="No" onYes={() => {}} onNo={() => { ask(false); onNo(); }}>Really</ConfirmDialog>}
    </>;
  }

  it("B85. Tab goes round in an open dialog, both ways, and back into it", () => {
    render(<Box />);
    button("Delete it").focus();
    fireEvent.click(button("Delete it"));
    expect(document.activeElement).toBe(button("No"));
    button("Yes").focus();
    key("Tab");
    expect(document.activeElement).toBe(button("Close"));
    key("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(button("Yes"));
    act(() => button("Yes").blur());
    key("Tab");
    expect(document.activeElement).toBe(button("Close"));
  });

  it("B91. the keyboard goes back to what opened it", () => {
    render(<Box />);
    button("Delete it").focus();
    fireEvent.click(button("Delete it"));
    key("Escape");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(button("Delete it"));
  });

  it("B91. also to the button of the menu it was picked in, and after Delete to the next row", async () => {
    app("Pilot", "Muffin", "Zebra");
    await screen.findByText("Pilot");
    const more = button("More for Muffin");
    more.focus();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(more);
    const names = () => [...document.querySelectorAll("[data-name]")].map((n) => n.textContent);
    const next = names()[names().indexOf("Muffin") + 1] ?? names()[names().indexOf("Muffin") - 1];
    button("Delete Muffin").focus();
    fireEvent.click(button("Delete Muffin"));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete project" })); });
    expect(names()).not.toContain("Muffin");
    expect(document.activeElement).toBe(button(`Delete ${next}`));
  });

  it("B91. after a join that is refused, the keyboard is in the field it was about", async () => {
    const b = browser("KXR-428", "Jakub");
    render(<App platform={b.platform} />);
    await waitFor(() => expect(button("Join party").disabled).toBe(false));
    button("Join party").focus();
    fireEvent.click(button("Join party"));
    act(() => b.player.emit({ status: "connecting" }));
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => b.player.emit({ status: "refused", error: "name_taken" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  });

  it("B98. Escape closes a dropdown with nothing to pick, and only that", () => {
    const closed = vi.fn();
    render(<ConfirmDialog kind="ask" title="Sure?" yes="Yes" no="No" onYes={() => {}} onNo={closed}>
      <Select label="Voice" value="" onChange={() => {}} options={[{ value: "a", label: "A", disabled: true }]} />
    </ConfirmDialog>);
    const field = screen.getByRole("combobox");
    field.focus();
    fireEvent.click(field);
    expect(screen.getByRole("listbox")).toBeTruthy();
    key("Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(closed).not.toHaveBeenCalled();
    key("Escape");
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("B99. Tab closes a menu and goes on from its button", async () => {
    app("Pilot");
    await screen.findByText("Pilot");
    button("More for Pilot").focus();
    fireEvent.click(button("More for Pilot"));
    key("Tab");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button("More for Pilot"));
  });

  it("B99. folding the sidebar and a screen whose button is gone keep the keyboard near", async () => {
    app("Pilot");
    const fold = await screen.findByRole("button", { name: "Collapse sidebar" });
    fold.focus();
    fireEvent.click(fold);
    expect(document.activeElement).toBe(button("Expand sidebar"));
    await openPlay();
    const start = card("Singleplayer").getByRole("button", { name: "Start singleplayer" });
    start.focus();
    fireEvent.click(start);
    await screen.findByRole("complementary", { name: "Party" });
    expect(document.activeElement).toBe(document.querySelector(".content"));
  });

  it("B109. the sidebar's items are buttons, which a middle click doesn't open", async () => {
    app("Pilot");
    expect((await screen.findByRole("link", { name: "Library" })).tagName).toBe("BUTTON");
  });

  it("B108. Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work in a field of the Linux app, unless something else has them", () => {
    vi.useFakeTimers();
    const did: string[] = [];
    document.execCommand = (what: string) => { did.push(what); return true; };
    undoKeys();
    render(<><input aria-label="Name" /><input aria-label="Own" onKeyDown={(e) => e.preventDefault()} /><button>Save</button></>);
    for (const [on, more] of [["Name", { key: "z" }], ["Name", { key: "Z", shiftKey: true }], ["Name", { key: "y" }], ["Own", { key: "z" }]] as const) fireEvent.keyDown(screen.getByLabelText(on), { ctrlKey: true, ...more });
    fireEvent.keyDown(button("Save"), { key: "z", ctrlKey: true });
    vi.runAllTimers();
    expect(did).toEqual(["undo", "redo", "redo"]);
  });
});

describe("Projects", () => {
  it("B90. the lowest project's menu opens above its button", () => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ width: 210, height: 300 }) as DOMRect;
    placeAt(el, { x: 100, y: innerHeight - 50, over: innerHeight - 90 });
    expect(el.style.top).toBe(`${innerHeight - 390}px`);
    placeAt(el, { x: 100, y: 100, over: 60 });
    expect(el.style.top).toBe("100px");
    // At the mouse, it still moves up as far as it needs.
    placeAt(el, { x: 100, y: innerHeight - 50 });
    expect(el.style.top).toBe(`${innerHeight - 304}px`);
  });

  it("B92. the search and the scroll position are there after the editor", async () => {
    app("Pilot", "Muffin");
    await screen.findByText("Pilot");
    fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "pil" } });
    const list = () => document.querySelector<HTMLElement>(".scroll")!;
    list().scrollTop = 120;
    fireEvent.scroll(list());
    fireEvent.click(button("Edit Pilot"));
    await waitFor(() => expect(screen.queryByLabelText("Search projects")).toBeNull());
    await open("Projects");
    expect((await screen.findByLabelText("Search projects") as HTMLInputElement).value).toBe("pil");
    await waitFor(() => expect(list().scrollTop).toBe(120));
  });

  it("B94. a notification about a deleted project has no Edit", async () => {
    const d = app();
    await open("Settings");
    const p = project("new", "Pilot");
    await act(async () => { d.projects.listeners.forEach((l) => l({ ...p, state: "copying" })); });
    await act(async () => { d.projects.rows = [p]; d.projects.listeners.forEach((l) => l(p)); });
    const pops = () => within(document.querySelector(".pops") as HTMLElement);
    expect(pops().getByRole("button", { name: "Edit" })).toBeTruthy();
    await open("Projects");
    await screen.findByLabelText("Search projects");
    fireEvent.click(await screen.findByRole("button", { name: "Delete Pilot" }));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete project" })); });
    fireEvent.click(button(/^Notifications/));
    const list = within(screen.getByRole("dialog", { name: "Notifications" }));
    expect(list.getByText(/Pilot/)).toBeTruthy();
    expect(list.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("B95. New project has what was in it after Escape, and is empty after Cancel", async () => {
    app("Pilot");
    await screen.findByText("Pilot");
    const box = async () => { fireEvent.click(button("New project")); return within(await screen.findByRole("dialog", { name: "New project" })); };
    let dialog = await box();
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Select from files" })); });
    fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Episode 4" } });
    key("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    dialog = await box();
    expect((dialog.getByLabelText("Name") as HTMLInputElement).value).toBe("Episode 4");
    expect(dialog.getByRole("button", { name: "Change video" })).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    dialog = await box();
    expect((dialog.getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect(dialog.getByRole("button", { name: "Select from files" })).toBeTruthy();
  });
});

describe("Games", () => {
  async function alone(recorded: string[] = []) {
    const d = app("Pilot");
    d.takes.recorded = recorded;
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "pilot");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await waitFor(() => expect(button(/^Finish early/).disabled).toBe(false));
    return d;
  }
  const close = () => fireEvent.click(within(document.querySelector(".titlebar") as HTMLElement).getByRole("button", { name: "Close" }));

  it("B96. closing one without a take asks nothing, by the app's button or the system's", async () => {
    const d = await alone();
    close();
    expect(d.window.calls).toEqual(["close"]);
    act(() => d.window.held!());
    expect(d.window.calls).toEqual(["close", "close"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("B96. with a take it asks", async () => {
    const d = await alone(["1"]);
    close();
    expect(screen.getByRole("alertdialog", { name: "Close the app?" }).textContent).toContain("The takes so far are lost.");
    expect(d.window.calls).toEqual([]);
  });

  it("B88. Result has what you ticked, and the folder, after another page", async () => {
    const d = await alone(["1"]);
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("checkbox", { name: /^Subtitles/ }));
    await act(async () => { fireEvent.click(button("Change the export folder")); });
    await open("Projects");
    await open("Result");
    await screen.findByText("1.2 GB");
    expect((screen.getByRole("checkbox", { name: /^Subtitles/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("D:\\Dubbing");
    fireEvent.click(button("Export"));
    expect(d.exporter.runs[0].options).toMatchObject({ subtitles: true, folder: "D:\\Dubbing" });
  });
});

describe("The microphone test", () => {
  it("B89. keeps Play when it reaches its 10 seconds", async () => {
    vi.useFakeTimers();
    const mic = new FakeMic();
    let stops = 0;
    // The second stop finds nothing recorded, as the browser's does.
    const stop = mic.stopRecording.bind(mic);
    mic.stopRecording = async () => { mic.seconds = stops++ ? 0 : 10; return stop(); };
    render(<TestMic port={mic} />);
    fireEvent.click(button("Record"));
    // The tick after the stop comes before React draws it.
    await act(async () => { for (let i = 0; i < 105; i++) { vi.advanceTimersByTime(100); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } });
    expect(stops).toBe(1);
    expect(button("Play")).toBeTruthy();
  });
});

describe("The window", () => {
  it("B105. Maximise is Restore in a maximised window", async () => {
    const d = app("Pilot");
    await screen.findByRole("button", { name: "Maximise" });
    // On a busy computer the button is found before the title bar listens.
    await waitFor(() => expect(d.window.maximised).toBeTruthy());
    act(() => d.window.maximised!(true));
    expect(button("Restore")).toBeTruthy();
    act(() => d.window.maximised!(false));
    expect(button("Maximise")).toBeTruthy();
  });

  it("B101, B102, B103, B104, B123. what can be marked and dragged, long names and the focus frames", () => {
    expect(css).toMatch(/\n\.app\{-webkit-user-select:none;user-select:none\}/);
    const text = css.match(/\n\.app :is\(([^{]*)\)\{-webkit-user-select:text;user-select:text\}/)![1];
    for (const on of ["input", "textarea", ".footer-status", ".dialog-p", ".notes-list"]) expect(text).toContain(on);
    for (const on of ["srv-log", "set-text"]) expect(css).toMatch(new RegExp(`\\.${on}\\{[^}]*-webkit-user-select:text;user-select:text`));
    expect(css).toMatch(/\n\.app :is\(img,a\)\{-webkit-user-drag:none\}/);
    expect(css).toMatch(/\n\.note-title\{overflow-wrap:anywhere;min-width:0/);
    expect(css).toMatch(/\n\.footer\{position:relative/);
    expect(css).toMatch(/\n\.set-side\{[^}]*margin:-4px;padding:4px 4px var\(--edge\)/);
  });
});
