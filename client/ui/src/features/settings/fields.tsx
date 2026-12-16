// Fields shared by Settings and the setup wizard (DUB-21), so the two stay in step.
import { useEffect, useState } from "react";
import type { PickerPort, ProjectsPort, Theme } from "../../ports";

const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** Theme: System, Light or Dark. */
export function ThemeField({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  return (
    <div>
      <span className="ilb" id="s-theme">Theme</span>
      <span role="radiogroup" aria-labelledby="s-theme" className="seg">
        {THEMES.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={id === theme} onClick={() => onTheme(id)}>{label}</button>
        ))}
      </span>
    </div>
  );
}

/** Projects folder with Change; reports what happened through `note`. */
export function FolderField({ projects, picker, note }: { projects: ProjectsPort; picker?: PickerPort; note: (text: string, problem?: boolean) => void }) {
  const [folder, setFolder] = useState("");
  useEffect(() => { projects.folder().then(setFolder); }, [projects]);

  async function change() {
    try {
      const picked = await picker?.folder();
      if (!picked) return;
      setFolder(await projects.setFolder(picked));
      note("Projects folder changed");
    } catch (err) {
      note(`Couldn't change the projects folder: ${String(err)}`, true);
    }
  }

  return (
    <div>
      <span className="ilb">Projects folder</span>
      <span className="set-value">
        <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={folder}>{folder}</span>
        {picker && <button type="button" className="btn" onClick={() => void change()}>Change</button>}
      </span>
    </div>
  );
}
