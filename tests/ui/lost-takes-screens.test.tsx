// DUB-219: the accepted screens U1 to U8. Jakub, 2 Jan: "starting without update should be locked not prompted with
// unnecessary dialog".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { ClipFile, LobbyView, PlayerView, Project } from "../../client/ui/src/ports";
import { browser, FakeExport, playDesktop } from "./fakes/platform";
import { hostParty } from "./fakes/play";
import { onPhone } from "./fakes/phone";
import { choose } from "./fakes/select";

const css = readFileSync("client/ui/src/components/app.css", "utf8");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const bar = () => document.querySelector(".footer-status")!.textContent!;
const dialog = (name: string) => screen.findByRole("alertdialog", { name });

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  localStorage.clear();
  frames = [];
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

const row = (id: string, name: string, more: Partial<Project> = {}): Project => ({ id, name, lengthMs: 60_000, editedMs: 1, state: "ready", percent: null, origin: id, ...more });
const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
  lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }, { id: "3", character: "b", startMs: 4000, endMs: 5000, text: "Go" }],
};
const person = (peer: number, name: string, connected = true) => ({ peer, name, device: "browser" as const, connected });

async function app() {
  const d = playDesktop({ choice: "online" });
  const exporter = new FakeExport();
  d.projects.rows = [row("a", "Pilot"), row("k", "Kitchen stories")];
  d.projects.scripts = { a: SCRIPT, k: SCRIPT };
  render(<App platform={{ ...d.platform, exporter }} />);
  await screen.findByText("Pilot", { selector: "[data-name]" });
  return { ...d, exporter };
}
type D = Awaited<ReturnType<typeof app>>;

const CAST = (more = {}): LobbyView["cast"] => [
  { id: "v", part: { kind: "player", name: "Sam" }, clips: { sent: 2, failed: 0, total: 2 }, ...more },
  { id: "b", part: { kind: "player", name: "Max" }, clips: { sent: 1, failed: 0, total: 1 } },
];
async function lobby(d: D) {
  await hostParty(d.host);
  act(() => d.host.emit({ players: [person(1, "Sam"), person(2, "Max")] }));
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: CAST() }));
}
const start = () => button("Start recording");
async function game(d: D) {
  await lobby(d);
  await waitFor(() => expect(start().disabled).toBe(false));
  press("Start recording");
  await screen.findByRole("button", { name: "End recording" });
}
const close = () => fireEvent.click(within(document.querySelector(".titlebar") as HTMLElement).getByRole("button", { name: "Close" }));

describe("U1. End recording waits for the takes on their way", () => {
  it("is off while some are sent, and says whose", async () => {
    const d = await app();
    await game(d);
    act(() => d.host.emit({ sending: [{ peer: 1, takes: 2 }] }));
    expect(button("End recording").disabled).toBe(true);
    expect(bar()).toBe("Waiting for 2 takes from Sam.");
    // It can be read whole beside the buttons in a 1280 window.
    expect(css).toContain("@media (max-width:1440px){.footer:has(.play-takes~.btn~.btn)>.btn{gap:6px;padding:0 12px}}");
    expect(within(screen.getByRole("row", { name: "Vela" })).getByText("Sending…")).toBeTruthy();
    act(() => d.host.emit({ sending: [] }));
    expect(button("End recording").disabled).toBe(false);
  });

  it("waits for whoever lost the connection, until they are removed", async () => {
    const d = await app();
    await game(d);
    act(() => d.host.emit({ players: [person(1, "Sam", false), person(2, "Max")], sending: [{ peer: 1, takes: 1 }] }));
    expect(button("End recording").disabled).toBe(true);
    expect(bar()).toBe("Waiting for Sam's takes.");
    fireEvent.click(within(screen.getByRole("row", { name: "Vela" })).getByRole("button", { name: "Remove Sam" }));
    const ask = await dialog("Remove Sam from the party?");
    expect(ask.textContent).toContain("The takes that are already here are kept.");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove player" }));
    expect(d.host.removed).toEqual([1]);
    act(() => d.host.emit({ players: [person(2, "Max")], sending: [], cast: [{ id: "v", part: { kind: "original" }, missing: 1 }, CAST()![1]] }));
    // Then the lines that are missing are confirmed, as always.
    press("End recording");
    expect((await dialog("End recording?")).textContent).toContain("2 lines have no take yet");
  });
});

describe("U2, U3. The dubbed video on its way", () => {
  it("Start recording waits for it, without a question", async () => {
    const d = await app();
    await lobby(d);
    await waitFor(() => expect(start().disabled).toBe(false));
    act(() => d.host.emit({ getting: [{ peer: 1, percent: 45 }] }));
    expect(start().disabled).toBe(true);
    expect(bar()).toBe("Sending the dubbed video to Sam, 45%Everyone has a character.");
    act(() => d.host.emit({ players: [person(1, "Sam", false), person(2, "Max")] }));
    expect(start().disabled).toBe(true);
    expect(bar()).toContain("Waiting for Sam to come back.");
    act(() => d.host.emit({ getting: [] }));
    expect(start().disabled).toBe(false);
  });

  it("closing the lobby and the app says who doesn't have it", async () => {
    const d = await app();
    await lobby(d);
    act(() => d.host.emit({ getting: [{ peer: 2, percent: 10 }] }));
    press("Close lobby");
    const ask = await dialog("Close the lobby?");
    expect(ask.textContent).toContain("Sam and Max will be disconnected. Max doesn't have the dubbed video yet.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    close();
    expect((await dialog("Close the app?")).textContent).toContain("Max doesn't have the dubbed video yet.");
  });
});

const PLAYING: Partial<PlayerView> = {
  status: "joined", me: 1, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", origin: "first", clips: [{ character: "Vela", count: 2 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Sam", kept: 0, takes: 0 }], people: [person(1, "Sam")],
};

/** Kitchen stories, edited and not saved. */
async function change() {
  press("Edit Kitchen stories");
  await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(2));
  fireEvent.click(screen.getByText("Bye", { selector: ".ed-lines *" }));
  press("Start +0.5 s");
}

describe("U4. The game's project can't be edited", () => {
  it("a player's own copy of it is off in Projects, whatever it's called", async () => {
    const d = await app();
    act(() => { d.projects.update("a", { origin: "first", name: "My copy" }); d.player.emit(PLAYING); });
    expect(button("Edit My copy").disabled).toBe(false);
    await change();
    act(() => d.player.emit({ recording: true }));
    fireEvent.click(within(await dialog("Leave without saving?")).getByRole("button", { name: "Keep editing" }));
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(within(await dialog("Leave without saving?")).getByRole("button", { name: "Discard changes" }));
    await screen.findByText("My copy", { selector: "[data-name]" });
    expect([button("Edit My copy").disabled, button("Edit My copy").title]).toEqual([true, "Edit it once the recording ends"]);
    expect(button("Delete My copy").disabled).toBe(true);
    expect(button("Edit Kitchen stories").disabled).toBe(false);
  });

  it("another project with changes asks before you're taken to Progress", async () => {
    const d = await app();
    act(() => d.player.emit(PLAYING));
    await change();
    act(() => d.player.emit({ recording: true }));
    const ask = await dialog("Leave without saving?");
    expect(ask.textContent).toContain("“Kitchen stories” is being edited. All changes will be lost.");
    expect(screen.queryByRole("table", { name: "Progress" })).toBeNull();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    expect(bar()).toContain("Not saved");
    act(() => d.player.emit({ recording: false, cancelled: true }));
    act(() => d.player.emit({ recording: true, cancelled: false }));
    fireEvent.click(within(await dialog("Leave without saving?")).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("table", { name: "Progress" })).toBeTruthy();
  });

  it("without changes you go straight there", async () => {
    const d = await app();
    act(() => d.player.emit(PLAYING));
    press("Edit Kitchen stories");
    await screen.findByLabelText("Kitchen stories video");
    act(() => d.player.emit({ recording: true }));
    expect(await screen.findByRole("table", { name: "Progress" })).toBeTruthy();
  });
});

describe("U5. A player's full disk", () => {
  it("the player reads why, and can try again", async () => {
    const d = await app();
    act(() => d.player.emit({ ...PLAYING, clips: [{ character: "Vela", count: 1 }], clipsNotKept: "disk_full" }));
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    await waitFor(() => expect(bar()).toBe("Failed to save the clips because your disk is full.Try again"));
    press("Try again");
    expect(d.player.clipWants).toBe(1);
  });

  it("the host reads why, and can send them again", async () => {
    const d = await app();
    await lobby(d);
    act(() => d.host.emit({ cast: CAST({ clips: { sent: 1, failed: 1, total: 2, diskFull: true } }) }));
    expect(start().disabled).toBe(true);
    expect(bar()).toContain("Failed to send the clips to Sam because their disk is full.");
    press("Try again Vela");
    expect(d.host.parts.at(-1)).toEqual(["v", { kind: "player", name: "Sam" }]);
  });
});

describe("U6. Closing the app while something is being done", () => {
  it.each([
    ["a new project is made", "“Pilot” is being made. All progress will be lost.", (d: D) => act(() => { d.projects.rows = [row("n", "Pilot")]; d.projects.update("n", { state: "finding", percent: 3 }); })],
    ["a project is cut", "“Pilot” is being edited. All changes will be lost.", (d: D) => act(() => { d.projects.update("a", { state: "copying", percent: 3 }); })],
  ] as const)("asks while %s", async (_, text, doing) => {
    const d = await app();
    doing(d);
    close();
    const ask = await dialog("Close the app?");
    expect(ask.textContent).toContain(text);
    expect(d.window.calls).toEqual([]);
    fireEvent.click(within(ask).getByRole("button", { name: "Close the app" }));
    expect(d.window.calls).toEqual(["close"]);
  });

  it("asks while a project file is made, and not once it is", async () => {
    const d = await app();
    d.picker.nextSave = "D:\\Pilot.dubit";
    fireEvent.contextMenu(screen.getByText("Pilot", { selector: "[data-name]" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export project" }));
    await waitFor(() => expect(d.projects.pending).toBeTruthy());
    close();
    expect((await dialog("Close the app?")).textContent).toContain("“Pilot” is being exported. All progress will be lost.");
    fireEvent.click(within(await dialog("Close the app?")).getByRole("button", { name: "Cancel" }));
    await act(async () => d.projects.pending!.done());
    close();
    expect(screen.queryByRole("alertdialog", { name: "Close the app?" })).toBeNull();
  });
});

const clip = (id: string, startMs: number): ClipFile => ({ line: { id, character: "Vela", startMs, endMs: startMs + 2_000, text: `Line ${id}` }, url: `blob:${id}`, leadMs: 3_000 });
const tick = (s: number) => act(() => {
  (document.querySelector("video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
/** A player in the browser, a second into a take. */
async function taking() {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = [clip("1", 5_000), clip("2", 9_000)];
  render(<App platform={b.platform} />);
  await act(async () => b.player.emit(PLAYING));
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  await waitFor(() => expect(button(/^Record/).disabled).toBe(false));
  press(/^Record/);
  tick(3.1);
  tick(4.5);
  return b;
}

describe("U7. A take stopped by leaving says why", () => {
  it.each([["a phone", true, "Recording stopped because you left the app."], ["a computer", false, "Recording stopped because you left the page."]] as const)("on %s", async (_, phone, text) => {
    if (phone) onPhone();
    const b = await taking();
    const video = document.querySelector("video")!;
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    await act(async () => { fireEvent.pause(video); });
    expect(b.mic.recording).toBe(false);
    expect(await screen.findByText(text)).toBeTruthy();
    await waitFor(() => expect(button(/^Retake/)).toBeTruthy());
  });

  it("a pause from a media key doesn't say so", async () => {
    await taking();
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    await act(async () => { fireEvent.pause(video); });
    expect(screen.queryByText(/because you left/)).toBeNull();
  });
});

describe("U8. Who ended it, and what is kept", () => {
  it("the host hears that a line is being recorded, and when it isn't", async () => {
    const b = await taking();
    expect(b.player.taking.at(-1)).toBe(true);
    press(/^Stop/);
    await waitFor(() => expect(b.player.taking.at(-1)).toBe(false));
  });

  it.each([["a phone", true], ["a computer", false]] as const)("after End recording the player reads that the last line is kept, on %s", async (_, phone) => {
    if (phone) onPhone();
    const b = await taking();
    await act(async () => b.player.emit({ recording: false }));
    expect(await screen.findByText("Ola ended the recording. What you said in the last line is kept.")).toBeTruthy();
    expect(screen.getAllByText("Waiting for the host to export.").length).toBeGreaterThan(0);
  });

  it("with nothing being said, only who ended it; gone once the video comes", async () => {
    const b = await taking();
    press(/^Stop/);
    await waitFor(() => expect(button(/^Retake/)).toBeTruthy());
    await act(async () => b.player.emit({ recording: false }));
    expect(await screen.findByText("Ola ended the recording.")).toBeTruthy();
    await act(async () => b.player.emit({ result: { got: 1, of: 2 } }));
    expect(screen.queryByText("Ola ended the recording.")).toBeNull();
  });

  it.each([["a phone", true], ["a computer", false]] as const)("a cancelled game is said in the lobby, once, on %s", async (_, phone) => {
    if (phone) onPhone();
    const b = await taking();
    await act(async () => b.player.emit({ recording: false, cancelled: true }));
    expect(await screen.findByText("Ola cancelled the game.")).toBeTruthy();
    expect(screen.getAllByText("Ola cancelled the game.")).toHaveLength(1);
    await act(async () => b.player.emit({ recording: true, cancelled: false }));
    expect(screen.queryByText("Ola cancelled the game.")).toBeNull();
  });

  it("the host sees who is recording before ending it, also with every line saved", async () => {
    const d = await app();
    await game(d);
    act(() => d.host.emit({ taking: [1], cast: [{ ...CAST()![0], kept: 2 }, { ...CAST()![1], kept: 0 }] }));
    press("End recording");
    const ask = await dialog("End recording?");
    expect(within(ask).getByText("Sam is recording a line right now.").tagName).toBe("P");
    expect(ask.querySelectorAll(".dialog-p>p")).toHaveLength(2);
    expect(css).toContain(".dialog-p>p+p{margin-top:12px}");
    expect(ask.textContent).toContain("1 line has no take yet");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    act(() => d.host.emit({ cast: [{ ...CAST()![0], kept: 2 }, { ...CAST()![1], kept: 1 }] }));
    press("End recording");
    expect((await dialog("End recording?")).textContent).toContain("Sam is recording a line right now.");
  });
});
