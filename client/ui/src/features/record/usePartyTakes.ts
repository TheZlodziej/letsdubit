import { useMemo } from "react";
import type { PlayerPort } from "../../ports";
import { PartyTakes } from "./partyTakes";

/** A player's takes for one game (DUB-38): they outlive the Record screen, so going to Progress and back keeps them. */
export function usePartyTakes(player: PlayerPort | undefined, recording: boolean): PartyTakes {
  // `recording` starts a new set: every game starts clean.
  return useMemo(() => new PartyTakes([], (line, at, rec, tries, normalize) => void player?.sendTake?.(line, at, rec, tries, normalize)), [player, recording]);
}
