import { useCallback, useEffect, useState } from "react";
import type { ProjectsPort, VoicesStep } from "../ports";

/** How far making a project's voices is; `step` is missing until the first news. */
export interface Voicing { percent: number; step?: VoicesStep }

/** The project's voices while they're made (DUB-102): how far, null when nothing makes them, undefined until that's
 *  known; and Regenerate voices, which rejects with a message to show. */
export function useVoicing(projects: ProjectsPort, id: string): [Voicing | null | undefined, () => Promise<void>] {
  const [now, setNow] = useState<Voicing | null | undefined>(undefined);
  useEffect(() => {
    const off = projects.onVoicesProgress?.(id, (percent, step) => setNow({ percent, step }));
    const done = projects.onOriginals?.(id, () => setNow(null));
    // They may be made already (Jakub, 24 Dec: "when you enter it should immediately show the progress bar"). News that
    // came first is newer than this answer.
    let live = true;
    const answer = (v: Voicing | null) => { if (live) setNow((n) => (n === undefined ? v : n)); };
    (projects.voicing?.(id) ?? Promise.resolve(null)).then(answer, () => answer(null));
    return () => { live = false; off?.(); done?.(); };
  }, [projects, id]);
  const regenerate = useCallback(async () => {
    setNow({ percent: 0 });
    try { await projects.regenerateVoices?.(id); } finally { setNow(null); }
  }, [projects, id]);
  return [now, regenerate];
}
