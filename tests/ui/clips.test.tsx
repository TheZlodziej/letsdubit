// DUB-10: the host sees clips sent per character; players see clips downloaded.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { PlayerLobby } from "../../client/ui/src/features/player/PlayerLobby";
import { hostingDesktop, JAKUB, PLAYER_IDLE } from "./fakes/platform";
import type { Mic } from "../../client/ui/src/features/player";
import { choose, optionsOf } from "./fakes/select";
import { hostParty } from "./fakes/play";

const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }, { id: "n", name: "Narrator", colour: "#FFA36B" }],
  lines: [
    { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" },
    { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" },
    { id: "3", character: "b", startMs: 4000, endMs: 5000, text: "No" },
  ],
};
const OLA = { peer: 1, name: "Ola", device: "browser" as const, connected: true, micReady: true };
const row = (name: string) => document.querySelector(`[data-character="${name}"]`) as HTMLElement;

describe("Clips sent (DUB-10)", () => {
  it("tells the host session which project the cast is from", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = SCRIPT;
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.castProjects.at(-1)).toBe("a"));
  });

  // Was None, 1 / 2, All and "1 failed". "clips sent column should be either a checkmark or status (%) or cross (x) if it
  // fails and option to retry" (Jakub, 19 Dec 21:15).
  it("shows a percentage, a check mark, or a cross with Try again; nothing for the host's own", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = SCRIPT;
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(row("Vela")).toBeTruthy());
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 2 } },
      { id: "b", part: { kind: "player", name: "Ola" }, clips: { sent: 0, failed: 1, total: 1 } },
      { id: "n", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 0 } },
    ] }));
    await waitFor(() => expect(within(row("Vela")).getByText("50%")).toBeTruthy());
    expect(within(row("Vela")).queryByRole("button", { name: /Try again/ })).toBeNull();
    expect(within(row("Bolt")).getByRole("img", { name: "1 clip failed" }).querySelector("[data-icon=close]")).toBeTruthy();
    expect(row("Narrator").lastElementChild!.childNodes).toHaveLength(0);
    // Giving the same part again makes the failed clips wanted again (core_host.rs).
    fireEvent.click(within(row("Bolt")).getByRole("button", { name: "Try again Bolt" }));
    expect(d.host.parts).toEqual([["b", { kind: "player", name: "Ola" }]]);
    act(() => d.host.emit({ cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 2, failed: 0, total: 2 } },
      { id: "b", part: { kind: "player", name: "Ola" }, clips: { sent: 0, failed: 0, total: 1 } },
      { id: "n", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 0 } },
    ] }));
    await waitFor(() => expect(within(row("Vela")).getByRole("img", { name: "All clips sent" }).querySelector("[data-icon=check]")).toBeTruthy());
    expect(within(row("Bolt")).getByText("0%")).toBeTruthy();
  });
});

describe("Clips downloaded (DUB-10)", () => {
  const mic = { state: "allowed", devices: [], device: null, level: 0, pick: () => {}, retry: () => {} } as unknown as Mic;
  const view = { ...PLAYER_IDLE, status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [OLA],
    roles: [{ name: "Vela", colour: "#A98BFF", lines: 31, playedBy: "Ola" }] };

  // DUB-36: in the Cast's last column, by my character.
  it("shows the count by each of my characters", () => {
    render(<PlayerLobby view={{ ...view, clips: [{ character: "Vela", count: 12 }] }} mic={mic} onAgain={() => {}} />);
    expect(screen.getByLabelText("Vela clips downloaded").textContent).toBe("12 / 31");
  });

  it("starts at none", () => {
    render(<PlayerLobby view={{ ...view, clips: [] }} mic={mic} onAgain={() => {}} />);
    expect(screen.getByText("0 / 31")).toBeTruthy();
  });
});
