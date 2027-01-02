import { useEffect, useMemo, useRef } from "react";
import type { PlayerPort, PlayerView, TakeShelf } from "../../ports";
import { PartyTakes } from "./partyTakes";

/** A player's takes for one game (DUB-38): they outlive the Record screen, so going to Progress and back keeps them, and
 *  with a shelf also the page (DUB-123). */
export function usePartyTakes(player: PlayerPort | undefined, view: PlayerView, recording: boolean, shelf?: TakeShelf): PartyTakes {
  const { code } = view;
  // An older host doesn't say which game it is: then the takes last as long as the page.
  const game = view.game ?? null;
  // `recording` starts a new set: every game starts clean.
  // What was being said as recording ended is kept a moment later (DUB-213); not in a game that began since.
  const now = useRef(view);
  now.current = view;
  const takes = useMemo(() => new PartyTakes([], (line, at, rec, tries, normalize) => {
    if (now.current.code === code && (now.current.game ?? null) === game && !now.current.cancelled) void player?.sendTake?.(line, at, rec, tries, normalize);
  },
    shelf && recording && game !== null ? { load: () => shelf.load(code, game), save: (line) => shelf.save(code, game, line), stand: (line) => shelf.stand(code, game, line) } : undefined), [player, recording, shelf, code, game]);
  useEffect(() => { if (recording) void takes.restore(); }, [takes, recording]);
  useEffect(() => takes.setUnsent(view.unsent ?? []), [takes, view.unsent]);
  useEffect(() => takes.setLost(view.lost ?? []), [takes, view.lost]);
  return takes;
}
