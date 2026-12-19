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
const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true, micReady: true };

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

  it("Played by lists the host, each player and Keep original voice, and gives the part", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    const vela = await screen.findByLabelText("Vela played by") as HTMLButtonElement;
    expect(optionsOf(vela)).toEqual(["Choose a player", "Jakub (you)", "Ola", "Keep original voice"]);
    await choose(vela, "player:Ola");
    expect(d.host.parts.at(-1)).toEqual(["v", { kind: "player", name: "Ola" }]);
    await waitFor(() => expect((screen.getByLabelText("Vela played by") as HTMLButtonElement).value).toBe("player:Ola"));
    await choose(() => screen.getByLabelText("Bolt played by"), "original");
    expect(d.host.parts.at(-1)).toEqual(["b", { kind: "original" }]);
  });

  it("the footer says how many characters have no player", async () => {
    const d = await hostWithProject();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA] }));
    expect(await screen.findByText("2 characters without a player")).toBeTruthy();
    await choose(await screen.findByLabelText("Vela played by"), "host");
    expect(await screen.findByText("1 character without a player")).toBeTruthy();
    await choose(() => screen.getByLabelText("Bolt played by"), "player:Ola");
    expect(await screen.findByText("Everyone has a part")).toBeTruthy();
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

  it("says the cast comes once the host picks a project", () => {
    render(<PlayerLobby view={{ ...view, roles: [] }} mic={mic} onAgain={() => {}} />);
    expect(screen.getByText("The cast shows up here once Jakub picks a project.")).toBeTruthy();
  });
});
