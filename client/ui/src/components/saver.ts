import { useEffect, type RefObject } from "react";

/** What the open screen saves its changes with. False: they aren't saved, and it says why. */
export type Saver = RefObject<(() => Promise<boolean>) | null>;

/** Lets "Leave without saving?" save this screen (finding 94). */
export function useSaver(saver: Saver | undefined, save: () => Promise<boolean>) {
  useEffect(() => { if (saver) saver.current = save; });
  useEffect(() => () => { if (saver) saver.current = null; }, [saver]);
}
