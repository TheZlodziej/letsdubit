import { useEffect, useRef, useState } from "react";

/**
 * A game is over for a player from when the host ends recording until the next one starts,
 * so they wait on Result instead of an empty Record (Jakub, 17 Dec 21:26). A result arriving counts too.
 */
export function useGameOver(recording: boolean, result: boolean): boolean {
  const [over, setOver] = useState(false);
  const was = useRef(recording);
  useEffect(() => {
    if (recording) setOver(false);
    else if (was.current) setOver(true);
    was.current = recording;
  }, [recording]);
  return result || (!recording && over);
}
