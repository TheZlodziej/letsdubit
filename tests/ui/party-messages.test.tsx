// DUB-157: the next ten findings of the big test (Jakub, 26 Dec: "lets proceed with next batch"): a party's messages, the
// menu, and what is said about the dubbed video.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { playerNotes } from "../../client/ui/src/features/notifications/partyNotes";
import type { LobbyView, PlayerView } from "../../client/ui/src/ports";
import { ExportScreen } from "./fakes/exportScreen";
import { FakeExport, FakeMic, FakeTakes, browser, desktopPlayer, hostingDesktop, JAKUB, PLAYER_IDLE } from "./fakes/platform";
import { choose } from "./fakes/select";
import { card, hostParty, openPlay, startSolo } from "./fakes/play";

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const OLA = { peer: 1, name: "Ola", device: "desktop", connected: true, inLobby: true } as LobbyView["players"][number];
const AWAY = { ...OLA, connected: false };
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const marked = () => document.querySelector('nav [aria-current="page"], aside [aria-current="page"]')?.textContent ?? "";
/** What is on the screen now, with the buttons. */
const pops = () => [...document.querySelectorAll(".pop")].map((e) => [e.querySelector(".b")!.textContent, ...[...e.querySelectorAll(".btn.sm")].map((b) => b.textContent)].join(": "));
/** What the bell lists, with the buttons. */
function listed() {
  fireEvent.click(button(/^Notifications/));
  return within(screen.getByRole("dialog", { name: "Notifications" })).queryAllByRole("listitem")
    .map((e) => [e.querySelector(".note-title")!.textContent, ...[...e.querySelectorAll(".btn.sm")].map((b) => b.textContent)].join(": "));
}

const ROLES = [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola", kept: 0 }, { name: "Bolt", colour: "#3FE0A0", lines: 1, playedBy: "Jakub", kept: 1 }];
const PARTY = { status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: ROLES, clips: [{ character: "Vela", count: 1 }] };

async function player(where: string, view: Partial<PlayerView> = PARTY) {
  const d = where === "browser" ? browser() : desktopPlayer();
  render(<App platform={d.platform} />);
  if (where === "desktop") await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit(view));
  if (where === "desktop") await screen.findByRole("link", { name: "Lobby" });
  else await screen.findByRole("button", { name: "Leave party" });
  return d;
}

async function host() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: 0, state: "ready", percent: null }];
  d.projects.scripts.a = {
    characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#3FE0A0" }],
    lines: [{ id: "1", character: "v", startMs: 0, endMs: 1_000, text: "Hi" }, { id: "2", character: "b", startMs: 2_000, endMs: 3_000, text: "Go" }],
  };
  takes.lines.a = [{ id: "1", startMs: 0, endMs: 1_000 }, { id: "2", startMs: 2_000, endMs: 3_000 }];
  render(<App platform={{ ...d.platform, takes, exporter: new FakeExport(), mic: new FakeMic("allowed") }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  return d;
}

async function record(d: Awaited<ReturnType<typeof host>>) {
  await choose(() => screen.getByRole("combobox", { name: "Project" }), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 0 }, kept: 1 },
    { id: "b", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 1 }, kept: 0 }] }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("table", { name: "Progress" });
}

describe("34. Messages of a party go with it", () => {
  it.each(["desktop", "browser"])("a player's, %s: off the screen, and in the list without a button to a lobby that is gone", async (where) => {
    const d = await player(where);
    // In the lobby they'd see it for themselves.
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    act(() => d.player.emit({ hostAway: true }));
    expect(pops()).toContain("Jakub lost connection.: Lobby");
    act(() => d.player.emit({ status: "ended", ended: "lobby_closed", recording: false }));
    expect(pops()).toEqual(["Jakub closed the party."]);
    act(() => d.player.emit({ ...PARTY, code: "ABC-123", hostAway: false, ended: null }));
    expect(pops()).toEqual([]);
    expect(listed()).toEqual(["Jakub closed the party.", "Jakub lost connection."]);
  });

  it("the host's", async () => {
    const d = await host();
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    act(() => d.host.emit({ players: [AWAY] }));
    expect(pops()).toEqual(["Ola lost connection.: Lobby"]);
    act(() => d.host.emit({ status: "closed", code: null, players: [] }));
    expect(pops()).toEqual(["The party ended because the connection to the server was lost."]);
    await hostParty(d.host, { status: "open", code: "ABC-123", joinLink: null, players: [] });
    expect(pops()).toEqual([]);
  });
});

// Jakub, 26 Dec: "maybe when someone finishes recording their lines you can post a notification that they finished but i
// dont see a reason to post notification they they started doing something" (DUB-193).
describe("Who finished their lines", () => {
  const FINISHED = "Ola finished recording their lines.";
  const part = (id: string, name: string | null, missing: number) => ({ id, part: name ? { kind: "player" as const, name } : { kind: "host" as const }, missing });

  it("the host hears it once, with a way to Progress, and the last one as Everyone is done", async () => {
    const d = await host();
    await record(d);
    const at = (host: number, ola: number, sam: number) => act(() => d.host.emit({ cast: [part("v", null, host), part("b", "Ola", ola), part("c", "Sam", sam)] }));
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    at(1, 2, 1);
    at(1, 1, 1);
    expect(pops()).toEqual([]);
    at(1, 0, 1);
    expect(pops()).toEqual([`${FINISHED}: Progress`]);
    // Neither their own lines nor the same thing again.
    at(0, 0, 1);
    expect(pops()).toEqual([`${FINISHED}: Progress`]);
    at(0, 0, 0);
    expect(pops().join()).not.toContain("Sam");
  });

  it.each(["desktop", "browser"])("the other players hear it, %s, also of the host, but not of themselves or that a game started", async (where) => {
    const d = await player(where, { ...PARTY, name: "Sam", me: 2 });
    const at = (jakub: number, ola: number, sam: number) => act(() => d.player.emit({ recording: true, roles: [["Jakub", jakub], ["Ola", ola], ["Sam", sam]]
      .map(([playedBy, kept]) => ({ name: `${playedBy}'s`, colour: "#A98BFF", lines: 2, playedBy: playedBy as string, kept: kept as number })) }));
    at(0, 0, 0);
    await screen.findByRole("table", { name: "Progress" });
    expect(pops()).toEqual([]);
    at(1, 1, 1);
    at(1, 2, 1);
    at(1, 2, 2);
    at(2, 2, 2);
    // Progress shows it already, so it's only in the list.
    expect(pops()).toEqual([]);
    expect(listed()).toEqual(["Jakub finished recording their lines.: Progress", `${FINISHED}: Progress`]);
  });

  it("someone who comes back to a finished part, or a new game, isn't news", () => {
    const at = (playedBy: string | null, kept: number, recording = true): PlayerView => ({ ...PLAYER_IDLE, status: "joined", me: 5, hostName: "Jakub", recording, roles: [{ name: "Bolt", colour: "#3FE0A0", lines: 2, playedBy, kept }] });
    expect(playerNotes(at(null, 2), at("Ola", 2))).toEqual([]);
    expect(playerNotes(at("Ola", 0, false), at("Ola", 2))).toEqual([]);
    expect(playerNotes(at("Ola", 1), at("Ola", 2))).toHaveLength(1);
  });
});

describe("35. Someone who joins", () => {
  const at = (v: Partial<PlayerView>): PlayerView => ({ ...PLAYER_IDLE, status: "joined", me: 5, ...v });
  const titles = (a: PlayerView, b: PlayerView) => playerNotes(a, b).map((n) => n.title);

  it("hears nothing about what happened before", () => {
    const now = { hostName: "Jakub", people: [{ peer: 2, name: "Zosia", device: "browser" as const, connected: true }], recording: true, cancelled: false, hostAway: false };
    expect(titles(at({}), at(now))).toEqual([]);
    expect(titles(at(now), at({ ...now, people: [] }))).toEqual(["Zosia left."]);
    // The other players hear it too when the host removed someone (DUB-193).
    expect(titles(at(now), at({ ...now, people: [], removed: [2] }))).toEqual(["Zosia was removed from the party."]);
    expect(titles(at({ ...now, people: [] }), at(now))).toEqual(["Zosia joined the lobby."]);
  });

  it("still hears that the connection was lost", () => {
    expect(titles(at({}), at({ status: "reconnecting" }))).toEqual(["The connection was lost. Reconnecting…"]);
  });
});

describe("29. The host's messages during a game", () => {
  it("have no Lobby button, which would cancel it; those from before lose theirs", async () => {
    const d = await host();
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    act(() => d.host.emit({ players: [AWAY] }));
    expect(pops()).toEqual(["Ola lost connection.: Lobby"]);
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    await record(d);
    expect(pops()).toEqual(["Ola lost connection."]);
    act(() => d.host.emit({ players: [OLA] }));
    expect(pops()).toEqual(["Ola is back."]);
    // Everyone is done still leads to Progress.
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await screen.findByRole("navigation", { name: "Your lines" });
    act(() => d.host.emit({ cast: d.host.view.cast!.map((c) => ({ ...c, kept: 1 })) }));
    await waitFor(() => expect(pops()).toContain("Everyone is done.: Progress"));
  });
});

describe("38. Play", () => {
  it("opens the choice of modes, also from Singleplayer and after another page", async () => {
    render(<App platform={{ ...hostingDesktop(JAKUB, "online").platform, takes: new FakeTakes(), exporter: new FakeExport(), mic: new FakeMic("allowed") }} />);
    for (const leave of [false, true]) {
      await startSolo();
      if (leave) fireEvent.click(screen.getByRole("link", { name: "Projects" }));
      await openPlay();
      expect(card("Singleplayer").getByRole("button", { name: "Start singleplayer" })).toBeTruthy();
    }
  });
});

describe("39. In a Local party, which has no code, a player's menu", () => {
  it("marks the page they are on, and Back names it", async () => {
    const d = await player("desktop", { ...PARTY, code: "" });
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    expect(marked()).toBe("Lobby");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await waitFor(() => expect(button("Back").title).toBe("Back to Lobby"));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    expect(marked()).toBe("Record");
  });
});

describe("46. Progress when the host lost connection", () => {
  const row = (name: string) => within(screen.getByRole("table", { name: "Progress" })).getByRole("row", { name });

  it("shows it to the players, also when the host's lines are done", async () => {
    const d = await player("desktop");
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    expect(within(row("Bolt")).getByText("Done")).toBeTruthy();
    act(() => d.player.emit({ hostAway: true }));
    expect(within(row("Bolt")).getByText("Disconnected")).toBeTruthy();
    act(() => d.player.emit({ hostAway: false }));
    expect(within(row("Bolt")).getByText("Done")).toBeTruthy();
  });

  it("shows it to the host themselves", async () => {
    const d = await host();
    await record(d);
    await waitFor(() => expect(within(row("Vela")).queryByText("Disconnected")).toBeNull());
    act(() => d.host.emit({ status: "reconnecting" }));
    expect(within(row("Vela")).getByText("Disconnected")).toBeTruthy();
  });
});

describe("132. Sent to the players", () => {
  it("is said once they have the dubbed video", async () => {
    const exporter = new FakeExport();
    const show = (arrived: boolean | null) => <ExportScreen project="a" exporter={exporter} sharing arrived={arrived} />;
    const { rerender } = render(show(null));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates"));
    const says = () => screen.getByRole("status").textContent!;
    expect(says()).not.toContain("to the players");
    rerender(show(false));
    expect(says()).toContain("Sending to the players…");
    rerender(show(true));
    expect(says()).toContain("Successfully sent to the players.");
    expect(says()).not.toContain("Sending");
  });
});

describe("133. A player whose disk is full", () => {
  const FULL = { recording: false, result: { got: 3, of: 3 }, resultNotKept: "disk_full" as const };
  const download = () => screen.findByRole("button", { name: "Download Dubbed video" }) as Promise<HTMLButtonElement>;

  it("reads so instead of 100%, and Download gets the dubbed video once there is room", async () => {
    const d = await player("desktop");
    act(() => d.player.emit({ recording: true }));
    act(() => d.player.emit(FULL));
    expect((await download()).disabled).toBe(false);
    expect(document.querySelector(".footer-status")!.textContent).toBe("Failed to save it because your disk is full.");
    expect(screen.queryByText(/Getting the dubbed video/)).toBeNull();
    expect(pops()).not.toContain("The dubbed video is ready: Watch");
    fireEvent.click(await download());
    await waitFor(() => expect(d.player.keeps).toBe(1));
    expect(d.player.savedResult).toEqual([]);
    d.player.room = true;
    d.player.files = { video: "asset://dubbed.mp4", subtitles: "asset://dubbed.vtt", zip: { name: "Pilot.zip", size: 1 } };
    fireEvent.click(await download());
    await waitFor(() => expect(d.player.savedResult).toEqual(["zip"]));
  });

  it("reads so for the project too, and can ask for it again", async () => {
    const d = await player("desktop");
    act(() => d.player.emit({ recording: true }));
    const offer = { name: "Pilot.dubit", size: 5, getting: null, saved: false };
    act(() => d.player.emit({ recording: false, result: { got: 1, of: 3 }, projectFile: offer }));
    fireEvent.click(await screen.findByRole("button", { name: "Download Pilot.dubit" }));
    act(() => d.player.emit({ projectFile: { ...offer, notKept: "disk_full" } }));
    expect(document.querySelector(".footer-status")!.textContent).toBe("Failed to save it because your disk is full.");
    fireEvent.click(screen.getByRole("button", { name: "Download Pilot.dubit" }));
    expect(d.player.projectWants).toBe(2);
  });
});

describe("DUB-204. Play on a project in someone else's lobby", () => {
  const PILOT = { id: "a", name: "Pilot", lengthMs: 600_000, editedMs: 0, state: "ready" as const, percent: null };
  const play = async () => {
    fireEvent.contextMenu(await screen.findByText("Pilot", { selector: "[data-name]" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Play" }));
  };

  // Jakub, 31 Dec: "it doesnt do anything - it should just notify u that ur in lobby".
  it("says you're in one, once, and its button opens it", async () => {
    const d = desktopPlayer();
    d.projects.rows = [PILOT];
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(PARTY));
    fireEvent.click(await screen.findByRole("link", { name: "Projects" }));
    await play();
    await play();
    expect(pops()).toEqual(["You're already in a lobby.: Lobby"]);
    expect(screen.getByText("Leave it to play your own project.")).toBeTruthy();
    expect(marked()).toBe("Projects");
    fireEvent.click(within(document.querySelector<HTMLElement>(".pop")!).getByRole("button", { name: "Lobby" }));
    expect(marked()).toBe("Lobby");
  });

  it("in your own lobby still picks the project", async () => {
    await host();
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.contextMenu(await screen.findByText("Space Pirates", { selector: "[data-name]" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Play" }));
    expect(marked()).toBe("Lobby");
    expect(pops()).toEqual([]);
  });
});
