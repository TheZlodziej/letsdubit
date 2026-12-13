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

/** Whether the player belongs on P2 (in the lobby) rather than P1. */
export function inLobby(v: PlayerView): boolean {
  return v.status === "joined" || v.status === "reconnecting" || v.status === "ended";
}
