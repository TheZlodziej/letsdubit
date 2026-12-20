import { useEffect, useState } from "react";
import type { ProjectsPort } from "../ports";

/**
 * Brings a project made by an older version up to date when it's opened (DUB-56: its voices are split and saved in
 * it). While that runs, a box says so over the screen and nothing under it takes clicks or keys (Jakub, 20 Dec
 * 17:49). Shows nothing when the project is up to date already.
 */
export function ProjectUpdate({ projects, id }: { projects: ProjectsPort | undefined; id: string | null | undefined }) {
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => {
    if (!projects?.upgrade || !id) return;
    let live = true;
    const over = () => { if (live) setPercent(null); };
    // Export makes them if this fails, and says why.
    projects.upgrade(id, (p) => { if (live) setPercent(p); }).then(over, over);
    return () => { live = false; setPercent(null); };
  }, [projects, id]);
  useEffect(() => {
    if (percent === null) return;
    const key = (e: KeyboardEvent) => { e.stopPropagation(); e.preventDefault(); };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [percent === null]);
  if (percent === null) return null;
  return (
    <div className="overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="update-h" aria-describedby="update-p" className="dialog">
        <h2 id="update-h" className="dialog-h">Updating project</h2>
        <p id="update-p" className="dialog-p">Updating the project files to the latest version. This is done once.</p>
        <span style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--primary)" }}>
          <span className="mono" data-percent style={{ width: 36 }}>{percent}%</span>
          <progress max={100} value={percent} aria-label="Updating project" style={{ flex: 1 }} />
        </span>
      </div>
    </div>
  );
}
