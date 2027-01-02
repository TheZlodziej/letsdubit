// DUB-213, bugs B2 to B8 of the bug hunt of 1 January. Jakub, 2 Jan: "Okay".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { ClipFile, PlayerView } from "../../client/ui/src/ports";
import { browser, FakeExport, FakeUpdates, FakeVideos, hostingDesktop, JAKUB } from "./fakes/platform";
import { hostParty } from "./fakes/play";
import { onPhone } from "./fakes/phone";
import { choose } from "./fakes/select";

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
/** A finger or a mouse, which a click by a key isn't. */
const tap = (e: Element) => fireEvent.click(e, { detail: 1 });
const NAME = "Name";
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

const clip = (id: string, startMs: number): ClipFile => ({ line: { id, character: "Vela", startMs, endMs: startMs + 2_000, text: `Line ${id}` }, url: `blob:${id}`, leadMs: 3_000 });
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", clips: [{ character: "Vela", count: 2 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Sam", kept: 0, takes: 0 }], people: [{ peer: 2, name: "Sam", device: "browser", connected: true }],
};

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  localStorage.clear();
  frames = [];
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });
const byHand = () => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
};
const tick = (s: number) => act(() => {
  (document.querySelector("video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

/** A player in the browser, on Record. */
async function record() {
  byHand();
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = [clip("1", 5_000), clip("2", 9_000)];
  render(<App platform={b.platform} />);
  await act(async () => b.player.emit(LOBBY));
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  fireEvent.click(button("Record your lines"));
  await waitFor(() => expect(button(/^Record/).disabled).toBe(false));
  return b;
}
const startTake = () => { fireEvent.click(button(/^Record/)); tick(3.1); };

describe("B7. The host ends the game while you're speaking", () => {
  it("keeps and sends what you said, and only then says your takes are sent", async () => {
    const b = await record();
    startTake();
    expect(b.mic.recording).toBe(true);
    tick(4.5);
    await act(async () => b.player.emit({ recording: false }));
    await waitFor(() => expect(b.player.atRecord).toEqual([[true, 0], [false, 1]]));
    expect(b.player.sent).toMatchObject([{ line: "1" }]);
  });

  it("a game that was cancelled gets nothing", async () => {
    const b = await record();
    startTake();
    tick(4.5);
    await act(async () => b.player.emit({ recording: false, cancelled: true }));
    await waitFor(() => expect(b.player.atRecord.at(-1)).toEqual([false, 0]));
  });
});

describe("B6. Back and reload during a take", () => {
  it("a phone's Back stops the take, keeps it and stays on Record", async () => {
    onPhone();
    const b = await record();
    startTake();
    tick(4.5);
    const before = history.state.depth;
    const back = vi.spyOn(history, "go").mockImplementation(() => {});
    act(() => { dispatchEvent(new PopStateEvent("popstate", { state: { view: "record", depth: before - 1 } })); });
    expect(back).toHaveBeenCalledWith(1);
    await waitFor(() => expect(button("Retake")).toBeTruthy());
    expect(b.mic.recording).toBe(false);
    expect(screen.getByLabelText("Line 1 of 2")).toBeTruthy();
    // Without a take it goes back.
    act(() => { dispatchEvent(new PopStateEvent("popstate", { state: { view: "record", depth: before - 1 } })); });
    expect(await screen.findByRole("button", { name: "Record your lines" })).toBeTruthy();
  });

  it("a reload asks first, only during a take", async () => {
    await record();
    const reload = () => { const e = new Event("beforeunload", { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; };
    expect(reload()).toBe(false);
    startTake();
    expect(reload()).toBe(true);
    fireEvent.click(button(/^Stop/));
    await waitFor(() => expect(button(/^Retake/)).toBeTruthy());
    expect(reload()).toBe(false);
  });
});

describe("B5. Taps that come too late", () => {
  it("a second tap on Stop isn't Retake, and a later one is", async () => {
    onPhone();
    await record();
    fireEvent.click(button("Record"));
    tick(3.1); tick(4.5);
    fireEvent.click(button("Stop"));
    tap(await screen.findByRole("button", { name: "Retake" }));
    await act(async () => {});
    expect(button("Retake")).toBeTruthy();
    await wait(650);
    tap(button("Retake"));
    await waitFor(() => expect(button("Record")).toBeTruthy());
  });

  it("a new screen and a drawer take none for a moment", async () => {
    onPhone();
    await record();
    tap(button("Your lines"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await wait(400);
    tap(button("Your lines"));
    const drawer = screen.getByRole("dialog", { name: "Your lines" });
    tap(document.querySelector(".ph-scrim")!);
    tap(within(drawer).getByRole("button", { name: /Line 2/ }));
    expect(screen.getByRole("dialog", { name: "Your lines" })).toBe(drawer);
    await wait(400);
    tap(document.querySelector(".ph-scrim")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("B8. The window becomes a phone's, or stops being one", () => {
  it("a take goes on to its end, and the other screen has it", async () => {
    const phone = onPhone();
    const b = await record();
    startTake();
    act(() => phone.widen());
    tick(4.5);
    expect([b.mic.recording, !!document.querySelector(".app.phone")]).toEqual([true, true]);
    fireEvent.click(button("Stop"));
    await waitFor(() => expect(document.querySelector(".app.phone")).toBeNull());
    expect(button(/^Retake/)).toBeTruthy();
    // Not accepted for you either.
    expect(b.player.sent).toEqual([]);
  });

  it("what is typed to join a party stays", async () => {
    const phone = onPhone();
    const b = browser();
    render(<App platform={b.platform} />);
    const code = screen.getByLabelText("Lobby code");
    fireEvent.change(code, { target: { value: "KXR-428" } });
    fireEvent.change(screen.getByLabelText(NAME), { target: { value: "Sam" } });
    act(() => phone.widen());
    expect(document.querySelector(".app.phone")).toBeNull();
    expect((screen.getByLabelText("Lobby code") as HTMLInputElement).value).toBe("KXR-428");
    expect((screen.getByLabelText(NAME) as HTMLInputElement).value).toBe("Sam");
  });

  it("the screen doesn't change under a field that is typed in", async () => {
    const phone = onPhone();
    render(<App platform={browser().platform} />);
    const name = screen.getByLabelText(NAME);
    name.focus();
    act(() => phone.widen());
    expect(document.activeElement).toBe(name);
    act(() => name.blur());
    await wait(0);
    expect(document.querySelector(".app.phone")).toBeNull();
  });
});

describe("The host's game", () => {
  const project = (id: string, name: string) => ({ id, name, lengthMs: 600_000, editedMs: Date.now(), state: "ready" as const, percent: null });
  /** A party's game that is over and on Result. */
  async function result() {
    const d = hostingDesktop(JAKUB, "online");
    const exporter = new FakeExport(), videos = new FakeVideos(), updates = new FakeUpdates(null);
    d.projects.rows = [project("a", "Space Pirates"), project("b", "Pilot")];
    for (const id of ["a", "b"]) d.projects.scripts[id] = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={{ ...d.platform, exporter, videos, updates }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [], recording: true, cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 }] }));
    fireEvent.click(await screen.findByRole("link", { name: "Record" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "End recording?" })).getByRole("button", { name: "End recording" }));
    await screen.findByRole("button", { name: "Export" });
    return { ...d, exporter, videos, updates };
  }
  const go = (name: string) => fireEvent.click(screen.getByRole("link", { name }));

  it("B2. is exported after the lobby has the next project", async () => {
    const d = await result();
    go("Projects");
    fireEvent.contextMenu(await screen.findByText("Pilot"));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^(Host|Play|Dub)/ }));
    go("Result");
    fireEvent.click(await screen.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(d.exporter.runs.map((r) => r.project)).toEqual(["a"]));
  });

  it("B3. asks before its takes are lost once its export is deleted in Library", async () => {
    const d = await result();
    d.videos.rows = [{ folder: "D:\\Dub\\1", project: "Space Pirates", voices: ["Vela, Jakub"], lengthMs: 1000, sizeBytes: 10, dubbedMs: Date.now(), video: true } as never];
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => d.exporter.finish!("D:\\Dub\\1"));
    go("Library");
    fireEvent.click(await screen.findByRole("button", { name: /^Delete .*Space Pirates/ }));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })); });
    expect(d.videos.removed).toEqual(["D:\\Dub\\1"]);
    go("Result");
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    expect((await screen.findByRole("alertdialog", { name: "Back to the lobby?" })).textContent).toContain("This game isn't exported yet.");
  });
});

describe("B4. Update and restart", () => {
  const update = () => screen.queryByRole("alertdialog", { name: "Update available" });
  const start = async () => {
    const d = hostingDesktop(), updates = new FakeUpdates(), exporter = new FakeExport();
    d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 1000, editedMs: Date.now(), state: "ready", percent: null }];
    return { ...d, updates, exporter, platform: { ...d.platform, updates, exporter } };
  };

  it("waits while a project is being made", async () => {
    const d = await start();
    d.projects.rows = [{ ...d.projects.rows[0], state: "copying", percent: 10 }];
    render(<App platform={d.platform} />);
    await waitFor(() => expect(d.updates.checks).toBe(1));
    await act(async () => {});
    expect(update()).toBeNull();
    act(() => void d.projects.update("a", { state: "finding", percent: 50 }));
    expect(update()).toBeNull();
    act(() => void d.projects.update("a", { state: "ready", percent: null }));
    expect(update()).toBeTruthy();
  });

  it("asks before it closes an app with takes that aren't exported", async () => {
    const d = await start();
    const { UpdateDialog } = await import("../../client/ui/src/components/UpdateDialog");
    render(<UpdateDialog offer={d.updates.offer as never} updates={d.updates} lost="Your takes will be lost." onClose={() => {}} />);
    fireEvent.click(button("Update and restart"));
    expect([d.updates.installs, screen.getByRole("alertdialog", { name: "Close the app?" }).textContent?.includes("Your takes will be lost.")]).toEqual([0, true]);
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Update and restart"));
    fireEvent.click(button("Close the app"));
    expect(d.updates.installs).toBe(1);
    expect(update()).toBeTruthy();
  });
});
