import { useCallback, useEffect, useState } from "react";
import type { ProjectsPort, VoicesStep } from "../ports";

/** How far making a project's voices is; `step` is missing until the first news. */
export interface Voicing { percent: number; step?: VoicesStep }

/** The project's voices while they're made (DUB-102): how far, null when nothing makes them, and Regenerate voices, which
 *  rejects with a message to show. */
export function useVoicing(projects: ProjectsPort, id: string): [Voicing | null, () => Promise<void>] {
  const [now, setNow] = useState<Voicing | null>(null);
  useEffect(() => {
    const off = projects.onVoicesProgress?.(id, (percent, step) => setNow({ percent, step }));
    const done = projects.onOriginals?.(id, () => setNow(null));
    return () => { off?.(); done?.(); };
  }, [projects, id]);
  const regenerate = useCallback(async () => {
    setNow({ percent: 0 });
    try { await projects.regenerateVoices?.(id); } finally { setNow(null); }
  }, [projects, id]);
  return [now, regenerate];
}
