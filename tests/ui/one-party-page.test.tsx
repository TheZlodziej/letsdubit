// DUB-158, Jakub, 26 Dec: "the player should only see relevant screens so when in lobby show lobby only, when in record
// (progress/dub) show only record, when in results show only results."
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { LobbyView } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, desktopPlayer, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const OLA = { peer: 1, name: "Ola", device: "desktop", connected: true, inLobby: true } as LobbyView["players"][number];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const all = () => within(screen.getByRole("navigation", { name: "App" })).getAllByRole("link");
/** The party's pages in the sidebar. */
const pages = () => all().map((a) => a.title).filter((t) => ["Lobby", "Record", "Result"].includes(t));
const marked = () => all().filter((a) => a.getAttribute("aria-current")).map((a) => a.title);
const exporting = () => waitFor(() => expect(button("Export").disabled).toBe(false));

function desktop() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: 0, state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1_000, text: "Hi" }] };
  takes.lines.a = [{ id: "1", startMs: 0, endMs: 1_000 }];
  return { ...d, takes, platform: { ...d.platform, takes, exporter: new FakeExport(), mic: new FakeMic("allowed") } };
}

describe("The host", () => {
  it("has Lobby, then Record, then Result, and Lobby again", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
    expect([pages(), marked()]).toEqual([["Lobby"], ["Lobby"]]);
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 1 }, kept: 1 }] }));
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await screen.findByRole("table", { name: "Progress" });
    expect([pages(), marked()]).toEqual([["Record"], ["Record"]]);
    // Play leads to the lobby, and asks as Lobby did.
    fireEvent.click(link("Play"));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Cancel the game?" })).getByRole("button", { name: "Keep recording" }));
    fireEvent.click(button("End recording"));
    await exporting();
    expect([pages(), marked()]).toEqual([["Result"], ["Result"]]);
    // A look into the lobby doesn't end the game, so its Result stays (DUB-148).
    fireEvent.click(link("Play"));
    await screen.findByRole("button", { name: "Close lobby" });
    expect([pages(), marked()]).toEqual([["Result"], ["Play"]]);
    fireEvent.click(link("Result"));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Back to lobby" }));
    await screen.findByRole("button", { name: "Close lobby" });
    expect([pages(), marked()]).toEqual([["Lobby"], ["Lobby"]]);
  });

  it("alone has none, then Result", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await screen.findByRole("button", { name: /^Finish early/ });
    expect([pages(), marked()]).toEqual([[], ["Play"]]);
    await waitFor(() => expect(button(/^Finish early/).disabled).toBe(false));
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await exporting();
    expect([pages(), marked()]).toEqual([["Result"], ["Result"]]);
    expect(screen.getByText("Singleplayer", { selector: ".sbh" })).toBeTruthy();
  });
});

describe("A player", () => {
  async function playing() {
    const d = desktopPlayer();
    d.player.clipFiles = [{ line: { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "Hi" }, leadMs: 1000, url: "blob:1" }];
    d.player.files = { video: "asset://dubbed.mp4", subtitles: "asset://dubbed.vtt", zip: { name: "Space Pirates.zip", size: 2048 } };
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], recording: false,
      clips: [{ character: "Vela", count: 1 }], roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] }));
    await screen.findByRole("link", { name: "Lobby" });
    fireEvent.click(link("Lobby"));
    expect([pages(), marked()]).toEqual([["Lobby"], ["Lobby"]]);
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    return d;
  }

  it("has Record on Progress and on their lines, and gets back to it from the lobby", async () => {
    await playing();
    expect([pages(), marked()]).toEqual([["Record"], ["Record"]]);
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    expect([pages(), marked()]).toEqual([["Record"], ["Record"]]);
    fireEvent.click(button("Back"));
    await screen.findByRole("table", { name: "Progress" });
    fireEvent.click(button("Back"));
    await screen.findByRole("button", { name: "Leave party" });
    expect([pages(), marked()]).toEqual([["Record"], ["Play"]]);
    fireEvent.click(link("Record"));
    await screen.findByRole("table", { name: "Progress" });
  });

  it("has Result after the game, Lobby in the lobby, and still finds the video", async () => {
    const d = await playing();
    act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    expect([pages(), marked()]).toEqual([["Lobby"], ["Lobby"]]);
    const video = () => waitFor(() => expect(document.querySelector("video")).toBeTruthy());
    fireEvent.click(button("Back"));
    await video();
    expect(pages()).toEqual(["Result"]);
    fireEvent.click(button("Back to lobby"));
    fireEvent.click(link("Library"));
    fireEvent.click(link("Result"));
    await video();
    // The party ends: it isn't a game dubbed alone.
    act(() => d.player.emit({ status: "ended", ended: "lobby_closed" }));
    expect(pages()).toEqual(["Result"]);
    expect(screen.queryByText("Singleplayer", { selector: ".sbh" })).toBeNull();
  });
});
