// DUB-9: the host gives each character to a player; players see their parts.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { PlayerLobby } from "../../client/ui/src/features/player/PlayerLobby";
import { PLAYER_IDLE, playDesktop } from "./fakes/platform";
import { hostParty, startSolo } from "./fakes/play";
import type { Mic } from "../../client/ui/src/features/player";
import { choose, optionsOf } from "./fakes/select";

const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }],
  lines: [
    { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" },
    { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" },
    { id: "3", character: "b", startMs: 4000, endMs: 5000, text: "No" },
  ],
};
const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true };

// The project is picked in the lobby since DUB-36: Host party (or Start singleplayer) first.
async function hostWithProject(mode: "online" | "alone" = "online") {
  const d = playDesktop();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = SCRIPT;
  render(<App platform={d.platform} />);
  if (mode === "alone") await startSolo();
  else await hostParty(d.host, { status: "open", code: "KXR-428", players: [] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
  return d;
}

describe("Assign characters to players (DUB-9)", () => {
  it("tells the host session the cast once a party is open", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    await waitFor(() => expect(d.host.casts.at(-1)).toEqual([
      { id: "v", name: "Vela", colour: "#A98BFF", lines: 2 },
      { id: "b", name: "Bolt", colour: "#F57BBE", lines: 1 },
    ]));
  });

  // "remove the Choose a player option now since keep original is the default" (Jakub, 19 Dec 21:14).
  it("Played by lists the host, each player and Keep original voice, and gives the part", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    const vela = await screen.findByLabelText("Vela played by") as HTMLButtonElement;
    expect(optionsOf(vela)).toEqual(["Jakub (you)", "Ola", "Keep original voice"]);
    await choose(vela, "player:Ola");
    expect(d.host.parts.at(-1)).toEqual(["v", { kind: "player", name: "Ola" }]);
    await waitFor(() => expect((screen.getByLabelText("Vela played by") as HTMLButtonElement).value).toBe("player:Ola"));
    await choose(() => screen.getByLabelText("Bolt played by"), "host");
    await choose(() => screen.getByLabelText("Bolt played by"), "original");
    expect(d.host.parts.at(-1)).toEqual(["b", { kind: "original" }]);
  });

  // "Keep original voice" is the default now (Jakub, 19 Dec 20:12), so the footer names who has no character instead.
  it("every character starts on Keep original voice, and the footer says who has no character", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    for (const c of ["Vela", "Bolt"]) expect((screen.getByLabelText(`${c} played by`) as HTMLButtonElement).value).toBe("original");
    expect(await screen.findByText("You and Ola have no character.")).toBeTruthy();
    await choose(await screen.findByLabelText("Vela played by"), "host");
    expect(await screen.findByText("Ola has no character.")).toBeTruthy();
    await choose(() => screen.getByLabelText("Bolt played by"), "player:Ola");
    act(() => d.host.emit({ cast: d.host.view.cast!.map((c) => ({ ...c, clips: { sent: c.clips!.total, failed: 0, total: c.clips!.total } })) }));
    expect(await screen.findByText("Everyone has a character.")).toBeTruthy();
  });

  it("Start recording asks first when a player has no character (Jakub, 19 Dec 20:12)", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA, { ...OLA, peer: 2, name: "Sam" }] }));
    await choose(await screen.findByLabelText("Vela played by"), "host");
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask.textContent).toContain("Ola and Sam have no character. Are you sure you want to start?");
    expect(d.host.recordingStarts).toBe(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.host.recordingStarts).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start recording" }));
    await waitFor(() => expect(d.host.recordingStarts).toBe(1));
  });

  it("Start recording starts at once when every player has a character, the host playing none", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    await choose(await screen.findByLabelText("Vela played by"), "player:Ola");
    act(() => d.host.emit({ cast: d.host.view.cast!.map((c) => ({ ...c, clips: { sent: c.clips!.total, failed: 0, total: c.clips!.total } })) }));
    expect(await screen.findByText("Everyone has a character.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    await waitFor(() => expect(d.host.recordingStarts).toBe(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("alone, the host plays everything and there is no list", async () => {
    await hostWithProject("alone");
    const vela = document.querySelector('[data-character="Vela"]') as HTMLElement;
    expect(within(vela).getByText("You")).toBeTruthy();
    expect(screen.queryByLabelText("Vela played by")).toBeNull();
  });
});

describe("Players see their parts (DUB-9)", () => {
  const mic = { state: "allowed", devices: [], device: null, level: 0, pick: () => {}, retry: () => {} } as unknown as Mic;
  const view = { ...PLAYER_IDLE, status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [OLA] };

  // DUB-36: no You play block; my characters say You in the Cast, with the clips I have.
  it("my characters say You in the Cast", () => {
    render(<PlayerLobby view={{ ...view, roles: [
      { name: "Vela", colour: "#A98BFF", lines: 31, playedBy: "Ola" },
      { name: "Bolt", colour: "#F57BBE", lines: 24, playedBy: "Jakub" },
    ] }} mic={mic} onAgain={() => {}} />);
    const vela = document.querySelector('[data-character="Vela"]') as HTMLElement;
    expect(within(vela).getByText("You")).toBeTruthy();
    expect(within(vela).getByLabelText("Vela clips downloaded").textContent).toBe("0 / 31");
    expect(within(document.querySelector('[data-character="Bolt"]') as HTMLElement).getByText("Jakub")).toBeTruthy();
  });

  it("a character nobody plays says Original voice, as on Progress", () => {
    render(<PlayerLobby view={{ ...view, roles: [{ name: "Vela", colour: "#A98BFF", lines: 31, playedBy: null }] }} mic={mic} onAgain={() => {}} />);
    expect(within(document.querySelector('[data-character="Vela"]') as HTMLElement).getByText("Original voice")).toBeTruthy();
  });

  it("says the cast comes once the host picks a project", () => {
    render(<PlayerLobby view={{ ...view, roles: [] }} mic={mic} onAgain={() => {}} />);
    expect(screen.getByText("The cast shows up here once Jakub picks a project.")).toBeTruthy();
  });
});
