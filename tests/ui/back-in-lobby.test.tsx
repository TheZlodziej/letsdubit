// Jakub, 20 Dec 04:31: "host could start another game before everyone pressed back to lobby" (DUB-49).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const person = (peer: number, name: string, more = {}) => ({ peer, name, device: "browser" as const, connected: true, micReady: true, ...more });
const start = () => screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;

describe("The host's Start recording", () => {
  it("waits for everyone connected to go back to the lobby, and says for whom", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    act(() => d.host.emit({ players: [person(1, "Ola"), person(2, "Sam")], cast: [{ id: "v", part: { kind: "host" } }] }));
    await waitFor(() => expect(start().disabled).toBe(false));

    act(() => d.host.emit({ players: [person(1, "Ola", { inLobby: false }), person(2, "Sam", { inLobby: false })] }));
    const both = "Waiting for Ola and Sam to go back to the lobby";
    expect(start().disabled).toBe(true);
    expect(start().title).toBe(both);
    expect(document.querySelector(".footer-status")?.textContent).toContain(both);

    // Sam's connection dropped: only Ola is waited for.
    act(() => d.host.emit({ players: [person(1, "Ola", { inLobby: false }), person(2, "Sam", { inLobby: false, connected: false })] }));
    expect(start().title).toBe("Waiting for Ola to go back to the lobby");
    act(() => d.host.emit({ players: [person(1, "Ola"), person(2, "Sam", { inLobby: false, connected: false })] }));
    expect(start().disabled).toBe(false);
  });
});

describe.each(["browser", "desktop"])("A player, %s", (where) => {
  it("is out of the lobby from the game's start until Back to lobby", async () => {
    const d = where === "browser" ? browser("KXR-428", "Ola") : desktopPlayer();
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    const now = () => d.player.inLobby.at(-1);
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], recording: false,
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] }));
    if (where === "desktop") fireEvent.click(await screen.findByRole("link", { name: "Lobby" }));
    await waitFor(() => expect(now()).toBe(true));
    act(() => d.player.emit({ recording: true }));
    await waitFor(() => expect(now()).toBe(false));
    act(() => d.player.emit({ recording: false, result: { got: 0, of: 0 } }));
    const back = await screen.findByRole("button", { name: "Back to lobby" });
    expect(now()).toBe(false);
    if (where === "desktop") {
      // A look at Settings isn't going back.
      fireEvent.click(screen.getByRole("link", { name: "Settings" }));
      expect(now()).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
    }
    fireEvent.click(where === "desktop" ? await screen.findByRole("button", { name: "Back to lobby" }) : back);
    await waitFor(() => expect(now()).toBe(true));
  });
});
