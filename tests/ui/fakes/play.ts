// Getting around Play (DUB-36): the three cards, then a lobby.
import { act, fireEvent, screen, within } from "@testing-library/react";
import type { LobbyView } from "../../../client/ui/src/ports";
import type { FakeHost } from "./platform";

export const OPEN: Partial<LobbyView> = { status: "open", code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: [] };

export async function openPlay() {
  fireEvent.click(await screen.findByRole("link", { name: "Play" }));
  return screen.findByRole("heading", { name: "Play" });
}

export const card = (name: "Host a party" | "Join a party" | "Singleplayer") => within(screen.getByRole(name === "Singleplayer" ? "region" : "form", { name }));

/** Play, Host party on the Host card (Online unless the card says Local), and the relay answers. */
export async function hostParty(host: FakeHost, view: Partial<LobbyView> = OPEN): Promise<HTMLElement> {
  await openPlay();
  // Local shows Host party only once the server's status has come in (it was Open Local server before): wait for it.
  fireEvent.click(await card("Host a party").findByRole("button", { name: "Host party" }));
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
