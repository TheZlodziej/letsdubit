import type { LobbyView } from "../../ports";

/** "Ola", "Ola and Sam", "Ola, Sam and Kim". */
export const names = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);

/** Who is connected to your party, or null; what locks the mode and the server's Stop (DUB-25). */
export function inParty(view: LobbyView | null): string | null {
  const there = (view?.players ?? []).filter((p) => p.connected).map((p) => p.name);
  return there.length ? `${names(there)} ${there.length === 1 ? "is" : "are"} in your party` : null;
}
