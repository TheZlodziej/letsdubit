// Jakub, 18 Dec 01:01: "there is as many buttons as the characters that tell you to record your lines. I think
// there should be just one and that you should be able to see how other players are doing".
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { SessionScreen } from "../../client/ui/src/features/session/SessionScreen";
import { PlayerLobby } from "../../client/ui/src/features/player/PlayerLobby";
import { PLAYER_IDLE } from "./fakes/platform";
import type { Mic } from "../../client/ui/src/features/player";

const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }, { id: "r", name: "Rook", colour: "#F59E0B" }],
  lines: [{ id: "a", character: "v", startMs: 1_000, endMs: 2_000, text: "Hold" }, { id: "c", character: "b", startMs: 3_000, endMs: 4_000, text: "Go" }, { id: "d", character: "r", startMs: 5_000, endMs: 6_000, text: "No" }],
};
const CLIPS = { sent: 0, failed: 0, total: 1 };
const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true };
const mic = { state: "allowed", devices: [], device: null, level: 0, pick: () => {}, retry: () => {} } as unknown as Mic;

describe("One Record button for all your characters (DUB-35)", () => {
  it("the host's Progress has one Record your lines button, none on the rows", () => {
    const onRecord = vi.fn();
    render(<SessionScreen onCancel={() => {}} view={{ status: "open", code: "K", joinLink: null, players: [OLA], recording: true, cast: [
      { id: "v", part: { kind: "host" }, clips: CLIPS, kept: 0 },
      { id: "b", part: { kind: "host" }, clips: CLIPS, kept: 1 },
      { id: "r", part: { kind: "player", name: "Ola" }, clips: CLIPS, kept: 0 },
    ] }} script={SCRIPT} hostName="Jakub" onRecord={onRecord} />);
    for (const row of screen.getAllByRole("row")) expect(within(row).queryByRole("button")).toBeNull();
    const buttons = screen.getAllByRole("button", { name: /Record/ });
    expect(buttons.map((b) => b.textContent)).toEqual(["Record your lines"]);
    fireEvent.click(buttons[0]);
    expect(onRecord).toHaveBeenCalledTimes(1);
    // Everyone's progress stays beside it.
    expect(within(screen.getByRole("row", { name: "Rook" })).getByText("Ola")).toBeTruthy();
  });

  it("a host who plays nobody has the Record button off", () => {
    render(<SessionScreen onCancel={() => {}} view={{ status: "open", code: "K", joinLink: null, players: [OLA], recording: true, cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: CLIPS, kept: 0 },
    ] }} script={SCRIPT} hostName="Jakub" onRecord={() => {}} />);
    // Changed by Jakub, 1 Jan: "the buttons should be the same, just disabled" (DUB-209).
    expect((screen.getByRole("button", { name: /Record/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a player back in the lobby while recording goes back to Record with one button", () => {
    const onRecord = vi.fn();
    render(<PlayerLobby view={{ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [OLA], recording: true,
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 3, playedBy: "Ola", kept: 1 }, { name: "Rook", colour: "#F59E0B", lines: 2, playedBy: "Ola", kept: 0 },
        { name: "Bolt", colour: "#22C55E", lines: 4, playedBy: "Jakub", kept: 2 }] }} mic={mic} onAgain={() => {}} onRecord={onRecord} />);
    const buttons = screen.getAllByRole("button", { name: /Record/ });
    expect(buttons.map((b) => b.textContent)).toEqual(["Record your lines"]);
    fireEvent.click(buttons[0]);
    expect(onRecord).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Waiting for Jakub to start/)).toBeNull();
    // How the others are doing.
    expect(within(document.querySelector('[data-character="Bolt"]') as HTMLElement).getByText("2 / 4")).toBeTruthy();
  });

  it("before recording starts the player waits, with no Record button", () => {
    render(<PlayerLobby view={{ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [OLA], recording: false,
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 3, playedBy: "Ola" }] }} mic={mic} onAgain={() => {}} onRecord={() => {}} />);
    expect(screen.queryByRole("button", { name: /Record your lines/ })).toBeNull();
    expect(screen.getByText(/Waiting for Jakub to start/)).toBeTruthy();
  });
});
