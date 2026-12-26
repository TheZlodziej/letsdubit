// DUB-162 (Jakub, 26 Dec, on Back and Forward skipping a deleted project's editor): "is it also the case for non-existing
// lobbies?" Back went to the Play page in their place.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { PlayerView } from "../../client/ui/src/ports";
import { browser, playDesktop } from "./fakes/platform";
import { hostParty, openServerTab, startSolo } from "./fakes/play";

const JOINED: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [] };
const ROLES = [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Sam" }];
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });
const says = (name: "Back" | "Forward", title: string) => waitFor(() => expect(button(name).title).toBe(title));
const lobby = () => screen.findByRole("complementary", { name: "Party" });
const open = async () => {
  const d = playDesktop();
  render(<App platform={d.platform} />);
  await h1("Projects");
  return d;
};

describe("Back and Forward skip a lobby that is closed", () => {
  it("the host's, closed while in Settings, also with the mouse's button", async () => {
    const d = await open();
    await hostParty(d.host);
    link("Settings");
    await h1("Settings");
    await says("Back", "Back to Lobby");
    act(() => d.host.emit({ status: "closed" }));
    // The choice of modes, open before the lobby was, is there again.
    await says("Back", "Back to Play");
    fireEvent.click(button("Back"));
    await h1("Play");
    await says("Back", "Back to Projects");
    await says("Forward", "Forward to Settings");
    act(() => history.forward());
    await h1("Settings");
  });

  it("the host's, closed from the lobby itself", async () => {
    const d = await open();
    await hostParty(d.host);
    fireEvent.click(button("Close lobby"));
    act(() => d.host.emit({ status: "closed" }));
    await h1("Play");
    await says("Back", "Back to Projects");
    fireEvent.click(button("Back"));
    await h1("Projects");
    await says("Forward", "Forward to Play");
  });

  // Found on the Mac, 26 Dec: Back was off, with older pages to go to.
  it("the host's Local server page, when it stops while open: Back goes to the pages before it (DUB-163)", async () => {
    const d = playDesktop({ choice: "local" });
    render(<App platform={d.platform} />);
    await h1("Projects");
    link("Settings");
    await h1("Settings");
    await hostParty(d.host);
    await openServerTab();
    act(() => d.host.emit({ status: "closed" }));
    await h1("Play");
    await says("Back", "Back to Settings");
    fireEvent.click(button("Back"));
    await h1("Settings");
    await says("Back", "Back to Projects");
    await says("Forward", "Forward to Play");
  });

  it("a player's, when the host closed it", async () => {
    const d = await open();
    act(() => d.player.emit(JOINED));
    link("Lobby");
    await lobby();
    link("Settings");
    await says("Back", "Back to Lobby");
    act(() => d.player.emit({ status: "ended", ended: "lobby_closed" }));
    await says("Back", "Back to Projects");
    fireEvent.click(button("Back"));
    await h1("Projects");
    await says("Forward", "Forward to Settings");
  });

  it("Singleplayer's, after Change mode", async () => {
    await open();
    await startSolo();
    // The choice of modes is not there while its lobby is: Back is to what was before.
    await says("Back", "Back to Projects");
    fireEvent.click(button("Change mode"));
    await h1("Play");
    link("Settings");
    await says("Back", "Back to Play");
    fireEvent.click(button("Back"));
    await h1("Play");
    await says("Back", "Back to Projects");
  });

  it("but not one that is open, with a new party in place of the old", async () => {
    const d = await open();
    await hostParty(d.host);
    link("Settings");
    act(() => d.host.emit({ status: "closed" }));
    await says("Back", "Back to Play");
    act(() => d.host.emit({ status: "open" }));
    await says("Back", "Back to Lobby");
    fireEvent.click(button("Back"));
    await lobby();
  });

  it("and the game's pages with it", async () => {
    const d = await open();
    act(() => d.player.emit({ ...JOINED, roles: ROLES }));
    link("Lobby");
    await lobby();
    act(() => d.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    act(() => d.player.emit({ recording: false, result: { got: 0, of: 0 } }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    await lobby();
    link("Settings");
    act(() => d.player.emit({ status: "idle" }));
    await waitFor(() => expect(button("Back").title).not.toMatch(/Lobby|Play|Result|Progress/));
  });

  it("in the browser, a player who left", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    act(() => b.player.emit({ ...JOINED, roles: ROLES }));
    await lobby();
    act(() => b.player.emit({ recording: true }));
    await screen.findByRole("table", { name: "Progress" });
    act(() => b.player.emit({ status: "ended", ended: "lobby_closed", recording: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Join another party" }));
    await screen.findByLabelText("Lobby code");
    await waitFor(() => expect([button("Back").disabled, button("Forward").disabled]).toEqual([true, true]));
  });
});
