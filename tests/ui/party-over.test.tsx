// DUB-115 (UX and clarity tests, 24 Dec): a party that ends lets its players go, and the next one starts in its lobby.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer, type FakePlayer } from "./fakes/platform";

const FRESH = { ended: null, recording: false, cancelled: false, result: null, projectFile: null, hostAway: false };
const JOINED = { ...FRESH, status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [], roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola" }] };
const ENDED = { status: "ended" as const, ended: "lobby_closed" as const, me: null };
const ZIP = { name: "Space Pirates.zip", size: 1024 };
const WAITING = "Waiting for the host to export.";

const apps = [["browser", () => browser()], ["app", () => desktopPlayer()]] as const;

async function playing(make: () => { platform: Parameters<typeof App>[0]["platform"]; player: FakePlayer }) {
  const p = make();
  render(<App platform={p.platform} />);
  if (p.platform.profile) await screen.findByRole("link", { name: "Play" });
  act(() => p.player.emit(JOINED));
  act(() => p.player.emit({ recording: true }));
  return p.player;
}
const saysItEnded = async (why = "Marek closed the party") => {
  await waitFor(() => expect(document.querySelector(".footer")!.textContent!.includes(why)).toBeTruthy());
  expect(screen.queryAllByText(WAITING)).toEqual([]);
  expect(screen.getByRole("button", { name: "Join another party" })).toBeTruthy();
};

describe.each(apps)("a party that ends (%s)", (_, make) => {
  it("during recording: the lobby says so, instead of waiting for the video", async () => {
    const player = await playing(make);
    act(() => player.emit(ENDED));
    await saysItEnded();
  });

  it("while waiting for the video: the lobby says so", async () => {
    const player = await playing(make);
    act(() => player.emit({ recording: false }));
    expect((await screen.findAllByText(WAITING)).length).toBeGreaterThan(0);
    act(() => player.emit(ENDED));
    await saysItEnded();
  });

  it("while the video is half in: the lobby says so", async () => {
    const player = await playing(make);
    act(() => player.emit({ recording: false, result: { got: 1, of: 3 } }));
    expect(await screen.findByText("Getting the dubbed video, 33%")).toBeTruthy();
    act(() => player.emit(ENDED));
    await saysItEnded("Failed to get the dubbed video because the party is over.");
    expect(screen.queryByText(/Getting the dubbed video/)).toBeNull();
  });

  it("with the whole video in: it stays to watch and download, without a project the host can't send", async () => {
    const player = await playing(make);
    player.files = { video: "asset://dubbed.mp4", subtitles: "asset://dubbed.vtt", zip: ZIP };
    act(() => player.emit({ recording: false, result: { got: 3, of: 3 }, projectFile: { name: "Pirates.dubit", size: 5, getting: null, saved: false } }));
    expect(await screen.findByRole("button", { name: "Download Pirates.dubit" })).toBeTruthy();
    act(() => player.emit(ENDED));
    expect(document.querySelector("video")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download Pirates.dubit" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download Space Pirates.zip" }));
    await waitFor(() => expect(player.savedResult).toEqual(["zip"]));
    const ok = screen.queryByRole("button", { name: "OK" });
    if (ok) fireEvent.click(ok);
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    await saysItEnded();
  });

  it.each([
    ["the last one ended", ENDED],
    ["they left the last one", { status: "idle" as const, me: null }],
  ])("the next party starts in its lobby after %s, and the host hears they're there", async (_, over) => {
    const player = await playing(make);
    act(() => player.emit({ recording: false }));
    expect((await screen.findAllByText(WAITING)).length).toBeGreaterThan(0);
    if (over.status === "idle") fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    act(() => player.emit(over));
    const again = screen.queryByRole("button", { name: "Join another party" });
    if (again) fireEvent.click(again);
    player.inLobby = [];
    act(() => player.emit({ ...FRESH, status: "connecting", code: "PSG-426", me: null }));
    act(() => player.emit({ ...JOINED, code: "PSG-426" }));
    expect(await screen.findByRole("main", { name: "Cast" })).toBeTruthy();
    expect(screen.queryAllByText(WAITING)).toEqual([]);
    expect(player.inLobby).not.toContain(false);
    // And its game works as the first one did.
    act(() => player.emit({ recording: true }));
    act(() => player.emit({ recording: false }));
    expect((await screen.findAllByText(WAITING)).length).toBeGreaterThan(0);
  });

  it("after leaving a running game, the next party starts in its lobby", async () => {
    const player = await playing(make);
    act(() => player.emit({ status: "idle", me: null }));
    if (screen.queryByRole("link", { name: "Play" })) fireEvent.click(screen.getByRole("link", { name: "Play" }));
    player.inLobby = [];
    act(() => player.emit({ ...FRESH, status: "connecting", code: "PSG-426", me: null }));
    act(() => player.emit({ ...JOINED, code: "PSG-426" }));
    expect(await screen.findByRole("main", { name: "Cast" })).toBeTruthy();
    expect(screen.queryAllByText(WAITING)).toEqual([]);
    expect(player.inLobby).not.toContain(false);
  });

  it("a short drop while waiting for the video changes nothing", async () => {
    const player = await playing(make);
    act(() => player.emit({ recording: false }));
    act(() => player.emit({ status: "reconnecting" }));
    act(() => player.emit({ status: "joined" }));
    expect((await screen.findAllByText(WAITING)).length).toBeGreaterThan(0);
  });
});

describe("Back after a party that ended (app)", () => {
  it("doesn't lead to the Result of a party you've left for another", async () => {
    const player = await playing(() => desktopPlayer());
    player.files = { video: "asset://dubbed.mp4", subtitles: "asset://dubbed.vtt", zip: ZIP };
    act(() => player.emit({ recording: false, result: { got: 3, of: 3 } }));
    act(() => player.emit(ENDED));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    fireEvent.click(await screen.findByRole("button", { name: "Join another party" }));
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Result" })).toBeNull();
  });
});
