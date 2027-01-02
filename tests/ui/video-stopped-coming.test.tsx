// DUB-208 (Jakub, 1 Jan: "when failed to receive video nothing happened (host disconnected)").
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { playerNotes } from "../../client/ui/src/features/notifications/partyNotes";
import type { PlayerView } from "../../client/ui/src/ports";
import { browser, desktopPlayer, PLAYER_IDLE } from "./fakes/platform";

const JOINED: PlayerView = { ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", roles: [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola" }] };
const HALF = { recording: false, result: { got: 1, of: 3 } };
const ENDED = { status: "ended" as const, ended: "lobby_closed" as const, me: null };
const AWAY = "Failed to get the dubbed video because Marek lost connection.";
const WAITED = "Marek lost connection. Waiting for them to come back.";
const OVER = "Failed to get the dubbed video because the party is over.";

const narrow = () => vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} }));
afterEach(() => vi.unstubAllGlobals());

const apps = [["app", () => desktopPlayer()], ["browser", () => browser()], ["phone", () => { narrow(); return browser(); }]] as const;

describe.each(apps)("the host disconnects while the dubbed video comes (%s)", (kind, make) => {
  const text = () => document.querySelector(kind === "phone" ? ".ph-screen" : ".panes")!.textContent!;
  const status = () => document.querySelector(kind === "phone" ? ".ph-screen" : ".footer")!.textContent!;
  async function getting(over: Partial<PlayerView> = HALF) {
    const p = make();
    render(<App platform={p.platform} />);
    if (p.platform.profile) await screen.findByRole("link", { name: "Play" });
    act(() => p.player.emit(JOINED));
    act(() => p.player.emit({ recording: true }));
    act(() => p.player.emit({ recording: false, ...over }));
    return p.player;
  }

  it("Result says that it failed and who is waited for, and goes on once they're back", async () => {
    const player = await getting();
    await waitFor(() => expect(text()).toContain("33%"));
    act(() => player.emit({ hostAway: true }));
    expect(text()).toContain(AWAY);
    expect(text()).not.toContain("33%");
    expect(status()).toContain(WAITED);
    act(() => player.emit({ hostAway: false, result: { got: 2, of: 3 } }));
    expect(text()).toContain("66%");
    expect(text()).not.toContain(AWAY);
    expect(status()).not.toContain(WAITED);
  });

  it("says so for the player's own connection too", async () => {
    const player = await getting();
    act(() => player.emit({ status: "reconnecting" }));
    expect(text()).toContain("Failed to get the dubbed video because the connection was lost.");
    expect(status()).toContain("The connection was lost. Reconnecting…");
  });

  it("says who is waited for before any of it came", async () => {
    const player = await getting({});
    act(() => player.emit({ hostAway: true }));
    expect(text()).toContain("Waiting for the host to export.");
    expect(status()).toContain(WAITED);
  });

  it("a video that is all in isn't a failure", async () => {
    const player = await getting({ result: { got: 3, of: 3 } });
    act(() => player.emit({ hostAway: true }));
    expect(status()).not.toContain(WAITED);
    act(() => player.emit(ENDED));
    expect(document.body.textContent).not.toContain("Failed to get");
  });

  it("the lobby says why there is no video when the party ends", async () => {
    const player = await getting();
    act(() => player.emit({ hostAway: true }));
    act(() => player.emit(ENDED));
    await waitFor(() => expect(status()).toContain(OVER));
    expect(screen.getByRole("button", { name: "Join another party" })).toBeTruthy();
  });

  it("a project file on its way when the party ends says that it failed", async () => {
    const player = await getting({ result: { got: 3, of: 3 }, projectFile: { name: "Pirates.dubit", size: 5, getting: { got: 1, of: 2 }, saved: false } });
    act(() => player.emit({ ...ENDED, hostAway: true }));
    expect(status()).toContain("Failed to download it because the party is over.");
    expect(status()).not.toContain(WAITED);
  });
});

describe("the notification", () => {
  const titles = (before: Partial<PlayerView>, after: Partial<PlayerView>) => playerNotes({ ...JOINED, ...before }, { ...JOINED, ...before, ...after }).map((n) => [n.kind, n.title]);

  it("says that the video failed, while the host is away and once the party ended", () => {
    expect(titles(HALF, { hostAway: true })).toEqual([["lost", AWAY]]);
    expect(titles({ ...HALF, hostAway: true }, ENDED)).toEqual([["err", OVER]]);
  });

  it("is the usual one with nothing on its way, or for someone the host removed", () => {
    expect(titles({}, { hostAway: true })).toEqual([["lost", "Marek lost connection."]]);
    expect(titles({ result: { got: 3, of: 3 } }, ENDED)).toEqual([["info", "Marek closed the party."]]);
    expect(titles(HALF, { ...ENDED, ended: "kicked" })).toEqual([["err", "The host removed you from the party."]]);
  });
});
