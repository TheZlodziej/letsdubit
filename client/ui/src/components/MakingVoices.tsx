import { useEffect, useState, type ReactNode } from "react";
import { Dialog, DialogProgress } from "./Dialog";
import { stepName } from "../features/speech/steps";
import type { ProjectsPort, VoicesStep } from "../ports";

/**
 * Covers the screen while the project's voices are made (Jakub, 20 Dec 22:36: "whole screen grayed out ... with %
 * progress and description of whats happening"). The percent is beside the
 * bar, as in every progress dialog (Jakub, 21 Dec 01:05): when a project is opened without them, and when they are made
 * again after a Save or a cut (DUB-57). Nothing under it takes clicks or keys (Jakub, 20 Dec 17:49). Shows nothing when there's nothing to do.
 * One dialog at a time (DUB-104): nothing of its own while `asking`, and `children` only when no voices are being made.
 */
export function MakingVoices({ projects, id, pane = false, asking = false, children }: {
  projects: Pick<ProjectsPort, "makeVoices" | "onVoicesProgress" | "onOriginals"> | undefined; id: string | null | undefined;
  /** Covers only the screen it's in (its nearest positioned parent), not the whole app: the sidebar and title bar still
   *  work and keys typed outside it aren't taken, while the work goes on in the background (the editor, DUB-63). */
  pane?: boolean;
  /** A question is open: it goes first, and takes its own keys. */
  asking?: boolean;
  /** Another progress dialog, for work that waits for the voices (a cut). */
  children?: ReactNode;
}) {
  const [now, setNow] = useState<{ percent: number; step?: VoicesStep } | null>(null);
  useEffect(() => {
    if (!projects?.makeVoices || !id) return;
    let live = true;
    const over = () => { if (live) setNow(null); };
    // Export makes them if this fails, and says why.
    projects.makeVoices(id, (percent, step) => { if (live) setNow({ percent, step }); }).then(over, over);
    return () => { live = false; setNow(null); };
  }, [projects, id]);
  // Made again in the background after a Save or a cut (DUB-57).
  useEffect(() => {
    if (!id) return;
    const off = projects?.onVoicesProgress?.(id, (percent, step) => setNow({ percent, step }));
    const done = projects?.onOriginals?.(id, () => setNow(null));
    return () => { off?.(); done?.(); };
  }, [projects, id]);
  const covered = now !== null && !asking;
  useEffect(() => {
    if (!covered) return;
    const key = (e: KeyboardEvent) => {
      // In a pane, keys typed in the sidebar or title bar go on as usual.
      const t = e.target instanceof Element ? e.target : null;
      if (pane && t && t !== document.body && !t.closest("[data-covered]")) return;
      e.stopPropagation(); e.preventDefault();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [covered, pane]);
  if (!now) return children;
  if (asking) return null;
  return (
    <Dialog kind="working" role="alertdialog" title="Making the voices" pane={pane} extra={<DialogProgress percent={now.percent} label="Making the voices" />}>
      {now.step ? stepName(now.step) : "Saving each voice…"}
    </Dialog>
  );
}
