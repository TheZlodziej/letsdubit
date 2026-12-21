// Jakub, 21 Dec 03:40: "go back to lobby on host account should make everyone go back (but only if it's durign the
// game [meaning cancel the game]). Prompt host that it will lose progress and everyone else will also be disconnected.
// I dont think it happened on web." (DUB-62)
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

afterEach(cleanup);

const person = (peer: number, name: string, more = {}) => ({ peer, name, device: "browser" as const, connected: true, micReady: true, ...more });

async function hostInGame() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
  render(<App platform={{ ...d.platform, takes }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
  await choose(() => screen.getByLabelText("Project"), "a");
  act(() => d.host.emit({ players: [person(1, "Ola"), person(2, "Sam"), person(3, "Tom", { connected: false })], cast: [{ id: "v", part: { kind: "player", name: "Ola" } }] }));
  const start = screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Start recording?" })).getByRole("button", { name: "Start recording" }));
  await screen.findByRole("button", { name: "End recording" });
  return { ...d, takes };
}

describe("The host going back to the lobby during a game", () => {
  it("asks first, naming who goes back, and Keep recording stays in the game", async () => {
    const d = await hostInGame();
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    const ask = screen.getByRole("alertdialog", { name: "Cancel the game?" });
    expect(ask.textContent).toContain("The takes so far are lost, and Ola and Sam go back to the lobby.");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("button", { name: "End recording" })).toBeTruthy();
    expect(d.host.cancels).toBe(0);
  });

  it("cancels the game for everyone and drops its takes", async () => {
    const d = await hostInGame();
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel the game" }));
    await waitFor(() => expect(d.host.cancels).toBe(1));
    expect(d.host.recordingEnds).toBe(0);
    expect(d.takes.calls).toContain("clear");
    await screen.findByRole("button", { name: "Start recording" });
    expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("Back from Progress asks the same", async () => {
    await hostInGame();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("alertdialog", { name: "Cancel the game?" })).toBeTruthy();
  });
});

describe.each(["browser", "desktop"])("A player, %s, when the host cancels the game", (where) => {
  const join = async () => {
    const d = where === "browser" ? browser("KXR-428", "Ola") : desktopPlayer();
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], recording: false,
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] }));
    if (where === "desktop") fireEvent.click(await screen.findByRole("link", { name: "Lobby" }));
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("button", { name: "Record your lines" });
    return d;
  };

  it("goes from Progress straight back to the lobby, not to Result", async () => {
    const d = await join();
    act(() => d.player.emit({ recording: false, cancelled: true }));
    await waitFor(() => expect(d.player.inLobby.at(-1)).toBe(true));
    expect(screen.queryByRole("button", { name: "Back to lobby" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Record your lines" })).toBeNull();
    if (where === "desktop") expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("goes from Record back to the lobby too", async () => {
    const d = await join();
    fireEvent.click(screen.getByRole("button", { name: "Record your lines" }));
    await waitFor(() => expect(d.player.inLobby.at(-1)).toBe(false));
    act(() => d.player.emit({ recording: false, cancelled: true }));
    await waitFor(() => expect(d.player.inLobby.at(-1)).toBe(true));
    expect(screen.queryByRole("button", { name: "Back to lobby" })).toBeNull();
  });
});
