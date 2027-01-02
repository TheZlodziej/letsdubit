// DUB-114, from the UX test Jakub asked to fix (24 Dec): "The window's X asks nothing. Takes are lost, and a host's
// party ends for everyone."
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { FakeExport, FakeMacWindow, playDesktop } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

afterEach(cleanup);

const person = (peer: number, name: string, more = {}) => ({ peer, name, device: "browser" as const, connected: true, ...more });

function app(window?: FakeMacWindow) {
  const d = playDesktop({ choice: "online" });
  const exporter = new FakeExport();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }] };
  d.takes.lines.a = [{ id: "1", startMs: 0, endMs: 1000 }, { id: "2", startMs: 2000, endMs: 3000 }];
  d.takes.recorded = ["1"];
  render(<App platform={{ ...d.platform, exporter, ...(window ? { window } : {}) }} />);
  return { ...d, exporter, window: window ?? d.window };
}
type D = ReturnType<typeof app>;

const pressClose = () => fireEvent.click(within(document.querySelector(".titlebar") as HTMLElement).getByRole("button", { name: "Close" }));
const ask = () => screen.getByRole("alertdialog", { name: "Close the app?" });
const answer = (name: string) => fireEvent.click(within(ask()).getByRole("button", { name }));

async function start() {
  const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
  await waitFor(() => expect(go.disabled).toBe(false));
  fireEvent.click(go);
}

async function alone(d: D) {
  await startSolo();
  await choose(() => screen.getByLabelText("Project"), "a");
  await start();
  const early = await screen.findByRole("button", { name: /^Finish early/ }) as HTMLButtonElement;
  await waitFor(() => expect(early.disabled).toBe(false));
}

async function finish() {
  const early = screen.getByRole("button", { name: /^Finish early/ }) as HTMLButtonElement;
  await waitFor(() => expect(early.disabled).toBe(false));
  fireEvent.click(early);
  fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Finish early?" })).getByRole("button", { name: "Finish" }));
  await screen.findByText("1.2 GB");
}

async function lobby(d: D, ...names: string[]) {
  await hostParty(d.host);
  act(() => d.host.emit({ players: names.map((n, i) => person(i + 1, n)) }));
}

async function hostGame(d: D) {
  await lobby(d, "Ola", "Sam");
  await choose(() => screen.getByLabelText("Project"), "a");
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "player", name: "Ola" } }] }));
  await start();
  fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Start recording?" })).getByRole("button", { name: "Start recording" }));
  await screen.findByRole("button", { name: "End recording" });
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "player", name: "Ola" }, kept: 1 }] }));
}

async function joined(d: D, recording: boolean) {
  await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], recording,
    roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] }));
}

describe("Closing the window", () => {
  it("while dubbing alone asks; Cancel stays, Close the app closes", async () => {
    const d = app();
    await alone(d);
    pressClose();
    expect(ask().textContent).toContain("The takes so far are lost.");
    expect(d.window.calls).toEqual([]);
    answer("Cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("button", { name: /^Finish early/ })).toBeTruthy();
    expect(d.window.calls).toEqual([]);
    pressClose();
    answer("Close the app");
    expect(d.window.calls).toEqual(["close"]);
  });

  it("with nothing recorded yet asks nothing: there is nothing to lose (DUB-216)", async () => {
    const d = app();
    d.takes.recorded = [];
    await alone(d);
    pressClose();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.window.calls).toEqual(["close"]);
  });

  it("asks until the game is exported, on other screens too", async () => {
    const d = app();
    await alone(d);
    await finish();
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    pressClose();
    expect(ask().textContent).toContain("The takes so far are lost.");
    answer("Cancel");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    pressClose();
    answer("Cancel");
    await act(async () => d.exporter.finish!("D:\\Dubbing\\Space Pirates"));
    pressClose();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.window.calls).toEqual(["close"]);
  });

  it("an export that failed doesn't count", async () => {
    const d = app();
    await alone(d);
    await finish();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => d.exporter.fail!(new Error("@disk_full")));
    pressClose();
    expect(ask()).toBeTruthy();
  });

  it("during a game you host says who is disconnected and that the takes are lost", async () => {
    const d = app();
    await hostGame(d);
    pressClose();
    expect(ask().textContent).toContain("Ola and Sam will be disconnected. The takes so far are lost.");
    expect(d.window.calls).toEqual([]);
  });

  it("with players in your lobby asks, on any screen", async () => {
    const d = app();
    await lobby(d, "Ola");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    pressClose();
    expect(ask().textContent).toContain("Ola will be disconnected.");
    expect(ask().textContent).not.toContain("takes");
  });

  it("asks in Setup too", async () => {
    const d = app();
    await lobby(d, "Ola");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("button", { name: "Run setup again" }));
    await screen.findByRole("heading", { name: "Set up Let's dub it!" });
    pressClose();
    answer("Close the app");
    expect(d.window.calls).toEqual(["close"]);
  });

  it("while you record in someone's party asks", async () => {
    const d = app();
    await joined(d, true);
    pressClose();
    expect(ask().textContent).toContain("The recording is still going on. You leave it and the party.");
  });

  it("with unsaved changes and players in your lobby is one question", async () => {
    const d = app();
    await lobby(d, "Ola");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    pressClose();
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(ask().textContent).toContain("Ola will be disconnected. Your unsaved changes will be lost.");
  });

  it("takes the place of another question about leaving", async () => {
    const d = app();
    await hostGame(d);
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    expect(screen.getByRole("alertdialog", { name: "Cancel the game?" })).toBeTruthy();
    act(() => d.window.held!());
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(ask()).toBeTruthy();
  });

  it("stops asking once there is nothing left to lose", async () => {
    const d = app();
    await lobby(d, "Ola");
    pressClose();
    expect(ask()).toBeTruthy();
    act(() => d.host.emit({ players: [] }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => d.host.emit({ players: [person(2, "Sam")] }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each(["nothing going on", "an empty lobby", "someone's lobby"])("closes at once with %s", async (what) => {
    const d = app();
    await screen.findByRole("heading", { name: "Projects" });
    if (what === "an empty lobby") await lobby(d);
    if (what === "someone's lobby") await joined(d, false);
    expect(d.window.held).toBeNull();
    pressClose();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.window.calls).toEqual(["close"]);
  });
});

// Alt+F4 and the taskbar's Close don't go through the drawn button; nor do a Mac's own button and ⌘W.
describe.each(["Windows", "a Mac"])("The system's close on %s", (where) => {
  it("asks the same", async () => {
    const d = app(where === "a Mac" ? new FakeMacWindow() : undefined);
    await alone(d);
    // The app holds the close a moment after the game shows.
    await waitFor(() => expect(d.window.held).toBeTruthy());
    act(() => d.window.held!());
    expect(ask().textContent).toContain("The takes so far are lost.");
    answer("Close the app");
    expect(d.window.calls).toEqual(["close"]);
  });
});
