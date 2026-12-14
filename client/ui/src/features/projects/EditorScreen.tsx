import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import type { Project, ProjectsPort } from "../../ports";
import { length } from "./format";

/**
 * The project editor (canvas: Line editor). Characters and lines are empty
 * until DubParty can find them (DUB-7); the video plays and the name can change.
 */
export function EditorScreen({ project, projects, onRenamed, onDirty, onBack }: {
  project: Project; projects: ProjectsPort; onRenamed: (p: Project) => void; onDirty: (dirty: boolean) => void; onBack: () => void;
}) {
  const [video, setVideo] = useState<string | null>(null);
  const [videoError, setVideoError] = useState("");
  const [name, setName] = useState(project.name);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = name !== project.name;

  useEffect(() => {
    let live = true;
    projects.videoUrl(project.id).then((u) => live && setVideo(u), (e) => live && setVideoError(String(e)));
    return () => { live = false; };
  }, [projects, project.id]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    setError("");
    try {
      const p = await projects.rename(project.id, name);
      setName(p.name);
      onRenamed(p);
      setStatus("Saved");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="main editor">
      <div className="editor-body">
        <section aria-label="Lines" className="editor-lines">
          <div className="phd"><span>Characters</span><span className="lbl" style={{ fontWeight: 400 }}>0</span></div>
          <div className="th" style={{ gridTemplateColumns: "36px 64px minmax(0, 1fr)" }}><span>#</span><span>Colour</span><span>Name</span></div>
          <div className="editor-empty" style={{ minHeight: 120 }}>No characters yet</div>
          <div className="phd" style={{ borderTop: "1px solid var(--line)" }}><span>Lines</span><span className="lbl" style={{ fontWeight: 400 }}>0</span></div>
          <div className="th" style={{ gridTemplateColumns: "36px 96px 104px minmax(0, 1fr)" }}><span>#</span><span>In</span><span>Character</span><span>Text</span></div>
          <div className="empty" style={{ flex: 1 }}>
            <strong>No lines yet</strong>
            <span>Finding the lines and who says them in the video comes next. Until then, this list stays empty.</span>
          </div>
        </section>
        <div className="editor-side">
          <div className="stage">
            {video
              ? <video src={video} controls preload="metadata" aria-label={`${project.name} video`} />
              : <span style={{ color: "#C9CED6", padding: 24 }}>{videoError || "Loading the video…"}</span>}
          </div>
          <form aria-label="Project" className="editor-project" onSubmit={(e) => void save(e)}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Project</h2>
            <div style={{ maxWidth: 360 }}>
              <label className="ilb" htmlFor="ed-name">Name</label>
              <input id="ed-name" className="fld" value={name} maxLength={80} aria-invalid={error ? true : undefined}
                aria-describedby={error ? "ed-name-e" : undefined}
                onChange={(e) => { setName(e.target.value); setError(""); setStatus(""); }} />
              {error && <span id="ed-name-e" className="err">{error}</span>}
            </div>
            <div style={{ display: "flex", gap: 24 }}>
              <div><span className="ilb">Length</span><span className="mono">{length(project.lengthMs)}</span></div>
            </div>
            <div>
              <button type="button" className="btn" onClick={() => void projects.reveal(project.id).catch((e) => setStatus(String(e)))}>
                <Icon name="folder" />Reveal in File Explorer
              </button>
            </div>
          </form>
        </div>
      </div>
      <footer className="footer">
        <button type="button" className="tb" onClick={onBack}><Icon name="back" />Projects</button>
        <div role="status" className="footer-status" style={{ color: dirty ? "var(--warn)" : undefined }}>{dirty ? "Not saved" : status}</div>
        <button type="button" className="btn" disabled={!dirty || saving} onClick={() => { setName(project.name); setError(""); }}>Discard</button>
        <button type="button" className="btn pri" disabled={!dirty || saving || !name.trim()} onClick={() => void save()}>Save</button>
      </footer>
    </main>
  );
}
