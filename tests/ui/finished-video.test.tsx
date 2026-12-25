// DUB-127: the finished video and Result (findings of 24 Dec).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";
import type { CastPart, DubbedVideo, LobbyView, PlayerView, Role } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeExport, FakeMic, FakeTakes, FakeVideos, hostingDesktop, JAKUB, PLAYER_IDLE } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const FOLDER = "D:\\Dubbing\\Space Pirates 2026-12-24";
const OLA = { peer: 1, name: "Ola", device: "browser", connected: true, inLobby: true } as LobbyView["players"][number];
const VELA: Role = { name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola", kept: 1, takes: 2 };
const CAST = [{ id: "v", part: { kind: "player", name: "Ola" } as CastPart, clips: { sent: 1, failed: 0, total: 1 }, kept: 1 }];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const castText = () => screen.getByRole("list", { name: "Cast" }).textContent;

/** A party whose game with Ola ended, on Result. */
async function ended() {
  const d = hostingDesktop(JAKUB, "online");
  const exporter = new FakeExport();
  const videos = new FakeVideos();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter, videos }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: CAST }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("table", { name: "Progress" });
  act(() => d.host.emit({ played: [VELA] }));
  fireEvent.click(button("End recording"));
  await waitFor(() => expect(button("Export").disabled).toBe(false));
  return { ...d, exporter, videos };
}

describe("The cast of a finished game (findings 59 and 60)", () => {
  it("the host's Result keeps who left, and doesn't follow the next game's cast", async () => {
    const d = await ended();
    expect(castText()).toBe("VelaOla2 takes");
    act(() => d.host.emit({ players: [], cast: [{ id: "v", part: { kind: "original" } }] }));
    expect(castText()).toBe("VelaOla2 takes");
    act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" } }] }));
    expect(castText()).toBe("VelaOla2 takes");
  });

  it("so does a player's; an older host's cast is the lobby's", () => {
    const view: PlayerView = { ...PLAYER_IDLE, status: "joined", roles: [{ ...VELA, playedBy: "Sam", takes: 0 }], played: [VELA] };
    const player = browser().player;
    const { rerender } = render(<ResultScreen view={view} player={player} onLobby={() => {}} />);
    expect(castText()).toBe("VelaOla2 takes");
    rerender(<ResultScreen view={{ ...view, played: [] }} player={player} onLobby={() => {}} />);
    expect(castText()).toBe("VelaSam0 takes");
  });
});

// Jakub, 25 Dec 03:10: "they shouldn't be able to start another game if video is still exporting".
describe("The next game and the last one's export (finding 131)", () => {
  it("Start recording waits for the export, and says so", async () => {
    const d = await ended();
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    fireEvent.click(link("Lobby"));
    act(() => d.host.emit({ cast: CAST }));
    await waitFor(() => expect(button("Start recording").title).toMatch(/^Exporting \d+%$/));
    expect(button("Start recording").disabled).toBe(true);
    expect(screen.getByText(/^Exporting \d+%$/)).toBeTruthy();
    await act(async () => d.exporter.finish!(FOLDER));
    expect(button("Start recording").disabled).toBe(false);
    expect(screen.queryByText(/^Exporting \d+%$/)).toBeNull();
  });

  const IN_GAME = { ...PLAYER_IDLE, status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [VELA], recording: true };
  it.each(["desktop", "browser"])("a %s player stays in the recording when the last video arrives", async (kind) => {
    const d = kind === "desktop" ? desktopPlayer() : browser("KXR-428");
    render(<App platform={d.platform} />);
    await (kind === "desktop" ? screen.findByRole("link", { name: "Play" }) : screen.findByRole("button", { name: "Join party" }));
    act(() => d.player.emit(IN_GAME));
    await screen.findByRole("table", { name: "Progress" });
    act(() => d.player.emit({ result: { got: 1, of: 3 } }));
    act(() => d.player.emit({ result: { got: 3, of: 3 } }));
    expect(screen.queryByRole("main", { name: "Dubbed video" })).toBeNull();
    expect(screen.getByRole("table", { name: "Progress" })).toBeTruthy();
  });
});

describe("Another destination for one export (finding 61)", () => {
  it("is still chosen when you come back to Result, so exporting again replaces it", async () => {
    const d = await ended();
    d.picker.nextFolder = "E:\\Once";
    fireEvent.click(button("Change the export folder"));
    await waitFor(() => expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("E:\\Once"));
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    await act(async () => d.exporter.finish!("E:\\Once\\Space Pirates"));
    fireEvent.click(link("Lobby"));
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("E:\\Once");
    fireEvent.click(button("Export"));
    expect(await screen.findByRole("alertdialog", { name: "Export again?" })).toBeTruthy();
  });
});

describe("Play in the Exported message (finding 184)", () => {
  it("plays the video when Library is already open", async () => {
    const d = await ended();
    const old: DubbedVideo = { folder: "C:\\V\\Old", video: "C:\\V\\Old\\Old (dubbed).mp4", project: "Old", voices: [], lengthMs: 1000, dubbedMs: 1 };
    d.videos.rows = [old];
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    fireEvent.click(link("Library"));
    await screen.findByText("Old");
    d.videos.rows = [{ ...old, folder: FOLDER, video: `${FOLDER}\\Space Pirates (dubbed).mp4`, project: "Space Pirates", dubbedMs: 2 }, old];
    d.videos.urls = { [FOLDER]: "asset://new.mp4" };
    await act(async () => d.exporter.finish!(FOLDER));
    fireEvent.click(await screen.findByRole("button", { name: "Play" }));
    const dialog = await screen.findByRole("dialog", { name: "Space Pirates" });
    await waitFor(() => expect(within(dialog).getByLabelText("Dubbed video").getAttribute("src")).toBe("asset://new.mp4"));
  });
});

describe("The player's bar in the light look (finding 65)", () => {
  it("has the look's own text colour, not the one over the video", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/^\.stage-bar\{[^}]*background:var\(--card\);color:var\(--text\)/m);
  });
});
