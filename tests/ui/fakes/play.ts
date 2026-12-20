// Getting around Play (DUB-36): the three cards, then a lobby.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { LobbyView } from "../../../client/ui/src/ports";
import { expect } from "vitest";
import type { FakeHost, FakeLocalServer } from "./platform";

export const OPEN: Partial<LobbyView> = { status: "open", code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: [] };

export async function openPlay() {
  fireEvent.click(await screen.findByRole("link", { name: "Play" }));
  return screen.findByRole("heading", { name: "Play" });
}

export const card = (name: "Host a party" | "Join a party" | "Singleplayer") => within(screen.getByRole(name === "Singleplayer" ? "region" : "form", { name }));

/** Host party, until it reaches the relay: on Local the server starts first (DUB-50). */
export async function pressHost(host: FakeHost) {
  const before = host.starts;
  fireEvent.click(await card("Host a party").findByRole("button", { name: "Host party" }));
  await waitFor(() => expect(host.starts).toBe(before + 1));
}

/** The Local server tab, there only while the server runs (DUB-50). */
export async function openServerTab() {
  fireEvent.click(await screen.findByRole("link", { name: "Local server" }));
  return screen.findByRole("heading", { level: 1, name: "Local server" });
}

/** The same desktop with its local server running already, as after the window reloads. */
export async function running<D extends { server: FakeLocalServer }>(d: D, port = 6767): Promise<D> {
  await d.server.start(port, true);
  return d;
}

/** Play, Host party on the Host card (Online unless the card says Local), and the relay answers. */
export async function hostParty(host: FakeHost, view: Partial<LobbyView> = OPEN): Promise<HTMLElement> {
  await openPlay();
  await pressHost(host);
  act(() => host.emit(view));
  const live = view.status === "open" || view.status === "connecting" || view.status === "reconnecting";
  // Not live (an error): stay on Play and hand back the Host card.
  return live ? screen.findByRole("complementary", { name: "Party" }) : screen.getByRole("form", { name: "Host a party" });
}

export async function startSolo() {
  await openPlay();
  fireEvent.click(card("Singleplayer").getByRole("button", { name: "Start singleplayer" }));
  return screen.findByRole("complementary", { name: "Party" });
}
