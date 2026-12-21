import { useEffect, useState } from "react";
import { stepName } from "../features/speech/steps";
import type { ProjectsPort, VoicesStep } from "../ports";

/**
 * Covers the screen while the project's voices are made (Jakub, 20 Dec 22:36: "whole screen grayed out ... with %
 * progress and description of whats happening"). No spinner, and laid out like the other dialogs with the percent beside
 * the bar, as in Moving projects (Jakub, 21 Dec 01:05: "We dont need the spinner if it has percentage. remove that and
 * make it more consistent with the rest of the ui"): when a project made by an older
 * version is brought up to date as it's opened (DUB-56), and when the voices are made again after a Save or a cut
 * (DUB-57). Nothing under it takes clicks or keys (Jakub, 20 Dec 17:49). Shows nothing when there's nothing to do.
 */
export function ProjectUpdate({ projects, id, pane = false }: {
  projects: ProjectsPort | undefined; id: string | null | undefined;
  /** Covers only the screen it's in (its nearest positioned parent), not the whole app: the sidebar and title bar still
   *  work and keys typed outside it aren't taken, while the work goes on in the background (the editor, DUB-63). */
  pane?: boolean;
}) {
  const [now, setNow] = useState<{ percent: number; step?: VoicesStep; upgrade: boolean } | null>(null);
  useEffect(() => {
    if (!projects?.upgrade || !id) return;
    let live = true;
    const over = () => { if (live) setNow(null); };
    // Export makes them if this fails, and says why.
    projects.upgrade(id, (percent, step) => { if (live) setNow({ percent, step, upgrade: true }); }).then(over, over);
    return () => { live = false; setNow(null); };
  }, [projects, id]);
  // Made again in the background after a Save or a cut (DUB-57).
  useEffect(() => {
    if (!id) return;
    const off = projects?.onVoicesProgress?.(id, (percent, step) => setNow((n) => ({ percent, step, upgrade: n?.upgrade ?? false })));
    const done = projects?.onOriginals?.(id, () => setNow((n) => (n?.upgrade ? n : null)));
    return () => { off?.(); done?.(); };
  }, [projects, id]);
  const covered = now !== null;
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
  if (!now) return null;
  const title = now.upgrade ? "Updating project" : "Making the voices";
  return (
    <div className={pane ? "ed-busy" : "overlay"}>
      <div role="alertdialog" aria-modal={!pane} aria-labelledby="update-h" aria-describedby="update-p" className="dialog">
        <h2 id="update-h" className="dialog-h">{title}</h2>
        <p id="update-p" className="dialog-p" style={{ marginBottom: 12 }}>{now.step ? stepName(now.step) : "Saving each voice…"}</p>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="mono lbl" data-percent style={{ width: 40 }}>{now.percent}%</span>
          <progress max={100} value={now.percent} aria-label={title} style={{ flex: 1 }} />
        </span>
        {now.upgrade && <p className="dialog-p" style={{ margin: "12px 0 0" }}>Updating the project files to the latest version. This is done once.</p>}
      </div>
    </div>
  );
}
