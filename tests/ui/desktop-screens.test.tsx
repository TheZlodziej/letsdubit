// DUB-222, the desktop app's changes of 2 January (U55 to U76). Jakub, 2 Jan: "ok im done. Accept U1 to U25 [...] U54 to U57, U59 to U64,
// U66 to U69, U72, U75 to U84". What the disk and folders do has its tests in Rust, beside the code.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { cutPath } from "../../client/ui/src/components/shortPath";
import { shortFile } from "../../client/ui/src/features/projects/format";
import { isSilent } from "../../client/ui/src/silent";
import { reason } from "../../client/ui/src/language";
import type { Project } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeUpdates, browser, playDesktop } from "./fakes/platform";
import { OPEN, hostParty, openPlay, startSolo } from "./fakes/play";
import { choose } from "./fakes/select";
import { openSettings } from "./fakes/settings";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const open = async (name: string) => { fireEvent.click(await screen.findByRole("link", { name })); };
const project = (id: string, name: string, more: Partial<Project> = {}): Project =>
  ({ id, name, lengthMs: 1000, editedMs: 1, state: "ready", percent: null, characters: 2, lines: 4, ...more });
const row = (id: string) => document.querySelector<HTMLElement>(`[data-project="${id}"]`)!;
const bar = () => document.querySelector(".footer-status")?.textContent ?? "";
/** What popped up, each with its text and buttons. */
const pops = () => [...document.querySelectorAll<HTMLElement>(".pop")];

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

function app(rows: Project[] = [], more: object = {}) {
  const d = playDesktop({ choice: "online" });
  d.projects.rows = rows;
  render(<App platform={{ ...d.platform, ...more }} />);
  return d;
}

describe("Projects", () => {
  it("U55. one the disk had no room for is unfinished, says so and can be tried again", async () => {
    const d = app([project("a", "Concert", { state: "unfinished", error: "@disk_full", characters: null, lines: null })]);
    await screen.findByText("Concert");
    const status = row("a").querySelector("[data-status=unfinished]")!;
    expect(status.textContent).toBe("Your disk is full.");
    fireEvent.click(button("Try again Concert"));
    await waitFor(() => expect(d.projects.retried).toEqual(["a"]));
  });

  it("U59. the smallest window leaves out Characters and Lines, and a cut status is whole on hover", async () => {
    app([project("a", "Concert", { needsVoices: true })]);
    await screen.findByText("Concert");
    const hidden = [...document.querySelectorAll("[data-wide]")].map((e) => e.textContent);
    expect(hidden).toEqual(["Characters", "Lines", "2", "4"]);
    expect(css).toMatch(/@container \(max-width:780px\)\{\.list-drop \.table>:is\(\.th,\.tr\)\{grid-template-columns:var\(--narrow\) !important\}\.list-drop \.table \[data-wide\]\{display:none\}\}/);
    expect(css).toMatch(/\.list-drop>\.scroll\{container-type:inline-size\}/);
    // Name, Length, Size, Edited and the buttons.
    expect(row("a").style.getPropertyValue("--narrow").match(/minmax\([^)]*\)|\d+px/g)).toHaveLength(5);
    expect(row("a").querySelector("[data-status] .cut")!.getAttribute("title")).toBe("Voices out of date, regenerate them");
  });

  it("U67. the column titles stay at the top", () => {
    expect(css).toMatch(/\.scroll>\.table>\.th\{position:sticky;top:0;[^}]*background:var\(--card\)/);
  });

  it("U72. one without characters says so, unless its voices are still being made", async () => {
    const d = app([project("a", "Concert", { characters: 0, lines: 0 }), project("b", "Pilot")]);
    await screen.findByText("Concert");
    expect(row("a").querySelector("[data-status]")!.textContent).toBe("No characters");
    expect(row("a").querySelector("[data-count=characters]")!.textContent).toBe("0");
    expect(row("b").querySelector("[data-status]")).toBeNull();
    act(() => void d.projects.update("a", { state: "finding", step: "words", percent: 5 }));
    await waitFor(() => expect(row("a").querySelector("[data-status]")).toBeNull());
  });

  it("U60. why an import failed stays until it's closed, with a long name shortened before its end", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const d = app();
      d.picker.nextProjectFile = "D:\\Shared\\Space Pirates, episode 4, the one with the very long goodbye.dubit";
      fireEvent.click(await screen.findByRole("button", { name: "Import project" }));
      await waitFor(() => expect(d.projects.pending).toBeTruthy());
      await act(async () => d.projects.pending!.fail("@damaged"));
      const said = "Failed to import “Space Pirates, episode 4, the one with the ve….dubit” because a file is damaged.";
      expect(bar()).toContain(said);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(bar()).toContain(said);
      fireEvent.click(within(document.querySelector<HTMLElement>(".footer-status")!).getByRole("button", { name: "Dismiss" }));
      expect(bar()).toBe("");
    } finally { vi.useRealTimers(); }
  });

  it("U60. names are shortened only when they're long", () => {
    expect(shortFile("Pilot.dubit")).toBe("Pilot.dubit");
    expect([...shortFile(`${"a".repeat(90)}.dubit`)]).toHaveLength(52);
    expect(shortFile("a".repeat(90))).toBe(`${"a".repeat(51)}…`);
  });

  it("U62. on another page a notification says how an import and an export ended", async () => {
    const d = app([project("a", "Camping 2026")]);
    fireEvent.click(await screen.findByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.pending).toBeTruthy());
    await open("Library");
    await act(async () => d.projects.pending!.done());
    expect(pops().map((p) => p.querySelector(".pop-title")!.textContent)).toEqual(["“Space Pirates” successfully imported."]);
    fireEvent.click(within(pops()[0]).getByRole("button", { name: "Open" }));
    await screen.findByText("Space Pirates", { selector: ".titlebar *" });
    await open("Projects");
    fireEvent.click(await screen.findByRole("button", { name: "More for Camping 2026" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export project" }));
    await waitFor(() => expect(d.projects.pending).toBeTruthy());
    await open("Library");
    await act(async () => d.projects.pending!.fail("@disk_full"));
    expect(pops()[0].textContent).toContain("Failed to export “Camping 2026”.Your disk is full.");
  });

  it("U62. while Projects is open only its status bar says so", async () => {
    const d = app();
    fireEvent.click(await screen.findByRole("button", { name: "Import project" }));
    await waitFor(() => expect(d.projects.pending).toBeTruthy());
    await act(async () => d.projects.pending!.done());
    expect(bar()).toContain("“Space Pirates” successfully imported.");
    expect(pops()).toHaveLength(0);
  });

  it("U75. a missing FFmpeg isn't blamed on the video", async () => {
    const d = app();
    d.projects.preview = async () => { throw "@no_ffmpeg"; };
    d.picker.next = "D:\\Concert.mp4";
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select from files" }));
    expect((await screen.findByText(/^Failed to open/)).textContent).toBe("Failed to open “Concert.mp4” because FFmpeg is missing.");
  });
});

describe("Settings and setup", () => {
  it("U56. leaving the projects says what happens to them", async () => {
    const d = app([project("a", "Pilot"), project("b", "Muffin")]);
    d.projects.where = "D:\\Old";
    await openSettings("Storage");
    await screen.findByText("D:\\Old");
    fireEvent.click(button("Change Projects folder"));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("2 projects are in D:\\Old. If you leave them, Projects won't show them until you pick that folder again.");
  });

  it("U66. a folder the app can't write in is refused, and the old one stays", async () => {
    const d = app();
    d.projects.where = "D:\\Old";
    d.projects.setFolder = async () => { throw "@folder_refused"; };
    await openSettings("Storage");
    await screen.findByText("D:\\Old");
    fireEvent.click(button("Change Projects folder"));
    await waitFor(() => expect(bar()).toBe("Failed to change the projects folder because the app isn't allowed to use this folder. Pick another one."));
    expect(screen.getByText("D:\\Old")).toBeTruthy();
  });

  // Jakub, 2 Jan: "i also was editing project and it didn't tell me to close it first".
  it("U66. the Projects folder can't be changed while a project is being edited", async () => {
    const d = app([project("a", "Pilot")]);
    d.projects.where = "D:\\Old";
    const change = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Change Projects folder" }));
    };
    fireEvent.click(await screen.findByRole("button", { name: "Edit Pilot" }));
    await waitFor(() => expect(row("a")).toBeNull());
    await openSettings("Storage");
    await change();
    await waitFor(() => expect(bar()).toBe("Close “Pilot” in Projects first."));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("D:\\Old")).toBeTruthy();
    // Projects closes it.
    await open("Projects");
    await waitFor(() => expect(row("a")).toBeTruthy());
    await openSettings("Storage");
    await change();
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
  });

  it("U61. a path is cut in the middle: its disk and last folder stay", () => {
    const path = "C:\\Users\\Jakub\\AppData\\Roaming\\Let's dub it!\\projects";
    expect(cutPath(path, 20)).toBe("C:\\Users\\…\\projects");
    expect(cutPath(path, 200)).toBe(path);
    expect(cutPath("/home/jakub/Videos/dubbed", 18)).toBe("/home/…/dubbed");
    expect(cutPath("D:\\A folder with a very long name\\B", 10)).toBe("D:\\…\\B");
    expect(css).toMatch(/@container \(max-width:560px\)\{\.set-row:has\(\.path\)\{flex-direction:column/);
  });

  it("U68. setup's last step has Download models in the bar, and Finish isn't the main button until they're here", async () => {
    const d = app();
    d.speech.none();
    await openSettings("Profile");
    fireEvent.click(button("Run setup again"));
    for (let i = 0; i < 4; i++) fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    const get = await screen.findByRole("button", { name: "Download models" });
    expect(get.closest(".footer")).toBeTruthy();
    expect([get.className, button("Finish").className]).toEqual(["btn pri", "btn"]);
    fireEvent.click(get);
    act(() => d.speech.step(40));
    expect(bar()).toContain("Downloading models 40%");
    fireEvent.click(button("Stop the download"));
    await screen.findByRole("button", { name: "Download models" });
    fireEvent.click(button("Download models"));
    await act(async () => d.speech.finish());
    await waitFor(() => expect(button("Finish").className).toBe("btn pri"));
    expect(screen.queryByRole("button", { name: "Download models" })).toBeNull();
  });

  it("U76. a microphone test without sound warns until the next one", async () => {
    const d = app();
    d.mic.silent = true;
    await openSettings("Audio");
    fireEvent.click(await screen.findByRole("button", { name: "Record" }));
    await act(async () => { fireEvent.click(button("Stop")); });
    expect(bar()).toBe("The microphone gives no sound. Check that it's connected and not muted.");
    // There is nothing to play.
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    d.mic.silent = false;
    fireEvent.click(button("Record"));
    expect(bar()).toBe("");
    await act(async () => { fireEvent.click(button("Stop")); });
    expect(button("Play")).toBeTruthy();
    expect(isSilent(new Float32Array([0, 0.001, -0.002]))).toBe(true);
    expect(isSilent(new Float32Array([0, 0.2]))).toBe(false);
  });

  it("U76. a player in the browser's lobby is warned too", async () => {
    const b = browser("KXR-428");
    const mic = new FakeMic();
    mic.silent = true;
    render(<App platform={{ ...b.platform, mic }} />);
    act(() => b.player.emit({ status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", people: [] }));
    fireEvent.click(await screen.findByRole("button", { name: "Record" }));
    await act(async () => { fireEvent.click(button("Stop")); });
    expect(bar()).toContain("The microphone gives no sound.");
  });
});

describe("Play and the lobby", () => {
  it("U57. the Project list has a search, and Enter picks the first one found", async () => {
    app([project("a", "Space Pirates"), project("b", "Film night")]);
    await startSolo();
    await waitFor(() => expect(screen.getByLabelText("Project").textContent).toBe("Pick a project"));
    fireEvent.click(screen.getByLabelText("Project"));
    const search = screen.getByLabelText("Search projects");
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "film" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(screen.getByLabelText("Project").textContent).toBe("Film night"));
  });

  it("U69. Play's three cards stay side by side in the smallest window", async () => {
    app();
    await openPlay();
    expect(document.querySelectorAll(".play-card")).toHaveLength(3);
    expect(css).toMatch(/@media \(max-width:1212px\)\{\.play-main\{--edge:12px\}\.play-cards\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\);grid-auto-rows:minmax\(440px,1fr\)/);
  });

  it("U69. People is right under the code, for the host and for a player", async () => {
    const order = () => {
      const all = screen.getByRole("complementary", { name: "Party" }).textContent!;
      return ["KXR-428", "People", "Name", "Microphone"].map((w) => all.indexOf(w, all.indexOf("KXR-428")));
    };
    const sorted = (n: number[]) => { expect(n.every((i) => i >= 0)).toBe(true); expect([...n].sort((a, b) => a - b)).toEqual(n); };
    const d = app();
    const party = await hostParty(d.host, { ...OPEN, players: [{ peer: 2, name: "Sam", device: "browser", connected: true }] });
    sorted(order());
    expect(party.textContent!.indexOf("Sam")).toBeLessThan(party.textContent!.indexOf("Browser link"));
    cleanup();
    const b = browser("KXR-428");
    render(<App platform={{ ...b.platform, mic: new FakeMic() }} />);
    act(() => b.player.emit({ status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", people: [] }));
    await screen.findByRole("complementary", { name: "Party" });
    sorted(order());
  });
});

describe("U64. an update waits until the recording ends", () => {
  const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }] };
  const bell = () => {
    if (!screen.queryByRole("dialog", { name: "Notifications" })) fireEvent.click(button(/^Notifications/));
    return within(screen.getByRole("dialog", { name: "Notifications" }));
  };
  const update = () => bell().getByRole("button", { name: "Update" }) as HTMLButtonElement;
  const start = async (updates: FakeUpdates) => {
    const d = playDesktop({ choice: "online" });
    d.projects.rows = [project("a", "Pilot")];
    d.projects.scripts.a = SCRIPT;
    d.takes.lines = { a: SCRIPT.lines };
    d.takes.recorded = ["1"];
    render(<App platform={{ ...d.platform, exporter: new FakeExport(), updates }} />);
    return d;
  };
  const record = async () => {
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await waitFor(() => expect(button(/^Finish early/).disabled).toBe(false));
  };
  const finish = async () => {
    // The bell's list closes first.
    fireEvent.pointerDown(document.body);
    fireEvent.click(button(/^Finish early/));
    const ask = screen.queryByRole("alertdialog");
    if (ask) fireEvent.click(within(ask).getByRole("button", { name: "Finish" }));
    await screen.findByText("1.2 GB");
  };

  it("Update is off and the text says why; on Result it works", async () => {
    await start(new FakeUpdates({ version: "0.9.0", current: "0.8.2" }));
    fireEvent.click(await screen.findByRole("button", { name: "Later" }));
    expect(update().disabled).toBe(false);
    fireEvent.pointerDown(document.body);
    await record();
    expect(update().disabled).toBe(true);
    expect(bell().getByText("0.9.0 is out and you have 0.8.2. You can update when the recording ends.")).toBeTruthy();
    await finish();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(update().disabled).toBe(false);
    expect(bell().getByText(/^0\.9\.0 is out and you have 0\.8\.2/).textContent).not.toContain("recording");
    fireEvent.click(update());
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Update available");
  });

  it("one found out during a recording goes to the bell, and opens nothing by itself over Result", async () => {
    const updates = new FakeUpdates({ version: "0.9.0", current: "0.8.2" });
    let answer = (_: unknown) => {};
    vi.spyOn(updates, "check").mockImplementationOnce(() => new Promise((ok) => { answer = ok as typeof answer; }));
    await start(updates);
    await record();
    await act(async () => answer(updates.offer));
    expect(update().disabled).toBe(true);
    await finish();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(update().disabled).toBe(false);
  });

  it("pressed in a lobby it opens there, where it would have waited until the lobby closed", async () => {
    const updates = new FakeUpdates({ version: "0.9.0", current: "0.8.2" });
    const d = await start(updates);
    fireEvent.click(await screen.findByRole("button", { name: "Later" }));
    act(() => d.player.emit({ status: "joined", me: 2, name: "Jakub", code: "KXR-428", hostName: "Ola", people: [] }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(update());
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Update available");
  });
});

it("U63, U66. the reasons fit after because", () => {
  expect(reason("@disk_needs\u001fmb\u001f36")).toBe("your disk needs 36 MB of free space");
  expect(reason("@folder_refused")).toBe("the app isn't allowed to use this folder. Pick another one");
});
