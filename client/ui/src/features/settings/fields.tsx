// Fields shared by Settings and the setup wizard (DUB-21), so the two stay in step.
import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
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

/** Projects folder with Change, which can take the projects along (Jakub, 19 Dec); reports what happened through `note`. */
export function FolderField({ projects, picker, note }: { projects: ProjectsPort; picker?: PickerPort; note: (text: string, problem?: boolean) => void }) {
  const [folder, setFolder] = useState("");
  /** The folder picked while there are projects in the old one: move them too? */
  const [ask, setAsk] = useState<{ to: string; count: number } | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => { projects.folder().then(setFolder); }, [projects]);

  const failed = (err: unknown) => note(`Couldn't change the projects folder: ${String(err)}`, true);

  async function change() {
    try {
      const picked = await picker?.folder("Projects folder", folder);
      if (!picked || picked === folder) return;
      const count = (await projects.list()).length;
      if (count) setAsk({ to: picked, count });
      else await use(picked);
    } catch (err) {
      failed(err);
    }
  }

  async function use(to: string) {
    setAsk(null);
    try {
      setFolder(await projects.setFolder(to));
      note("Projects folder changed");
    } catch (err) {
      failed(err);
    }
  }

  async function move(to: string) {
    setAsk(null);
    setPercent(0);
    try {
      const { left } = await projects.moveFolder(to, setPercent);
      setFolder(to);
      if (left) note(`Projects moved, but some old files are still in ${folder}`, true);
      else note("Projects moved");
    } catch (err) {
      note(`Couldn't move the projects: ${String(err)}`, true);
    } finally {
      setPercent(null);
    }
  }

  return (
    <div>
      <span className="ilb">Projects folder</span>
      <span className="set-value">
        <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={folder}>{folder}</span>
        {picker && <button type="button" className="btn" onClick={() => void change()}>Change</button>}
      </span>
      {ask && (
        <ConfirmDialog title="Move your projects too?" yes="Leave them" no="Move projects"
          onYes={() => void use(ask.to)} onNo={() => void move(ask.to)} onCancel={() => setAsk(null)}>
          {`${ask.count === 1 ? "1 project is" : `${ask.count} projects are`} in ${folder}.`}
        </ConfirmDialog>
      )}
      {percent !== null && (
        <div className="overlay">
          <div role="dialog" aria-modal="true" aria-labelledby="moving-h" className="dialog">
            <h2 id="moving-h" className="dialog-h">Moving projects</h2>
            <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
              <span className="mono lbl" style={{ width: 40 }}>{percent}%</span>
              <progress max={100} value={percent} aria-label="Moving projects" style={{ flex: 1 }} />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
