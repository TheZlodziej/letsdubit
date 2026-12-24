import { useEffect, useState } from "react";
import type { PlayerPort, PlayerView } from "../../ports";

export const PLAYER_IDLE: PlayerView = {
  status: "idle", error: null, ended: null, code: "", name: "", me: null, hostAway: false, hostName: null, people: [],
};

export function usePlayer(port: PlayerPort | undefined): PlayerView {
  const [view, setView] = useState<PlayerView>(PLAYER_IDLE);
  useEffect(() => port?.subscribe(setView), [port]);
  return view;
}

/** Tells the host when the player is in the lobby (true) or in a game (false); null: neither, so nothing changes (DUB-49). */
export function useTellLobby(port: PlayerPort | undefined, here: boolean | null) {
  useEffect(() => { if (here !== null) port?.setInLobby?.(here); }, [port, here]);
}

/** Still in the party: not removed, and it hasn't ended. */
export const isLive = (s: string) => s === "joined" || s === "reconnecting";

/** Whether the player belongs on P2 (in the lobby) rather than P1. */
export function inLobby(v: PlayerView): boolean {
  return v.status === "joined" || v.status === "reconnecting" || v.status === "ended";
}
