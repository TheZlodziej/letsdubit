import { useEffect, useRef, useState } from "react";

/**
 * A game is over for a player from when the host ends recording until the next one starts,
 * so they wait on Result instead of an empty Record (Jakub, 17 Dec 21:26). A result arriving counts too.
 * A game the host cancelled isn't over: there is no Result to wait for (DUB-62).
 */
export function useGameOver(recording: boolean, result: boolean, cancelled = false): boolean {
  const [over, setOver] = useState(false);
  const was = useRef(recording);
  useEffect(() => {
    if (recording || cancelled) setOver(false);
    else if (was.current) setOver(true);
    was.current = recording;
  }, [recording, cancelled]);
  return !cancelled && (result || (!recording && over));
}
