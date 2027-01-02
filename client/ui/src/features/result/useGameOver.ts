import { useEffect, useRef, useState } from "react";
import type { PlayerView } from "../../ports";
import { isLive } from "../player/usePlayer";

/**
 * Whether a player has a Result to be on. A game is over from when the host ends recording until the next one starts,
 * so they wait there instead of an empty Record (Jakub, 17 Dec 21:26). A result arriving counts too, but
 * not the last game's while the next one is recorded (DUB-127).
 * A game the host cancelled isn't over: there is no Result to wait for (DUB-62).
 * Nor is one whose party ended or was left: nothing more comes, and the next party starts in its lobby (DUB-115). Only a
 * dubbed video that is all in stays, to watch and download, when the party ends.
 */
export function useGameOver(view: PlayerView): boolean {
  const live = isLive(view.status);
  const recording = live && !!view.recording;
  const cancelled = !!view.cancelled;
  const [over, setOver] = useState(false);
  const was = useRef(recording);
  useEffect(() => {
    if (!live || recording || cancelled) setOver(false);
    else if (was.current) setOver(true);
    was.current = recording;
  }, [live, recording, cancelled]);
  if (cancelled) return false;
  const { result } = view;
  if (view.status === "ended") return !!result && result.of > 0 && result.got >= result.of;
  return live && !recording && (!!result || over);
}

/** Opens Result once there is one. Not when the host is in the lobby again already: a page opened anew stays there with them,
 *  and the video is under the bell (DUB-216). */
export function useOpensResult(there: boolean, hostInLobby: boolean | undefined, open: () => void) {
  const opened = useRef(false);
  useEffect(() => {
    if (!there) { opened.current = false; return; }
    if (opened.current || hostInLobby === true) return;
    opened.current = true;
    open();
  }, [there, hostInLobby]); // eslint-disable-line react-hooks/exhaustive-deps
}
