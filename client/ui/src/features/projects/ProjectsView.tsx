import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import type { PickerPort, Project, ProjectsPort } from "../../ports";
import { edited, length } from "./format";

const COLS = { gridTemplateColumns: "minmax(0, 2.4fr) 120px 70px 80px 100px 200px" };

/** H1 Projects: New project imports a video; each row shows its playback copy's progress. */
export function ProjectsView({ projects, picker, onHost }: { projects?: ProjectsPort; picker?: PickerPort; onHost: (p: Project) => void }) {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState<Project | null>(null);
  // The system picker is not modal: without this, each click opened another one.
  const [picking, setPicking] = useState(false);
  const pickingNow = useRef(false);

  useEffect(() => {
    if (!projects) return setRows([]);
    let live = true;
    const put = (p: Project) => setRows((all) => (all ?? []).some((r) => r.id === p.id) ? all!.map((r) => (r.id === p.id ? p : r)) : [p, ...(all ?? [])]);
    const stop = projects.subscribe((p) => live && put(p));
    projects.list().then((l) => live && setRows(l), (e) => live && setStatus(`Can't list projects: ${String(e)}`));
    return () => { live = false; stop(); };
  }, [projects]);

  const put = (p: Project) => setRows((all) => [p, ...(all ?? []).filter((r) => r.id !== p.id)]);
  const run = async (what: () => Promise<void>) => {
    setStatus("");
    try { await what(); } catch (e) { setStatus(String(e)); }
  };
  const create = () => run(async () => {
    if (pickingNow.current) return;
    pickingNow.current = true;
    setPicking(true);
    let path: string | null | undefined;
    try { path = await picker?.video(); } finally { pickingNow.current = false; setPicking(false); }
    if (path && projects) put(await projects.create(path));
  });
  const retry = (p: Project) => run(async () => {
    const row = await projects!.retry(p.id);
    setRows((all) => all!.map((r) => (r.id === p.id ? row : r)));
  });
  const remove = (p: Project) => run(async () => {
    setRemoving(null);
    await projects!.remove(p.id);
    setRows((all) => all!.filter((r) => r.id !== p.id));
    setStatus(`Removed ${p.name}`);
  });

  // Newest edited first, as the saved list comes back after a restart.
  const shown = (rows ?? [])
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.editedMs - a.editedMs);
  return (
    <>
      <h1 className="phd">Projects</h1>
      <div className="toolbar">
        <div style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
          <input className="fld" type="search" aria-label="Search projects" placeholder="Search" style={{ paddingLeft: 30 }}
            value={query} onChange={(e) => setQuery(e.target.value)} disabled={!rows?.length} />
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn pri" disabled={!projects || !picker || picking} onClick={() => void create()}><Icon name="plus" />New project</button>
      </div>
      <div className="th" style={COLS}>
        <span>Name</span><span>Characters</span><span>Lines</span><span>Length</span><span>Edited</span><span />
      </div>
      <div style={{ flex: 1, overflow: "auto" }}>
        {rows !== null && rows.length === 0 && (
          <div className="empty">
            <strong>No projects yet</strong>
            <span>Press New project and pick a video.</span>
          </div>
        )}
        {shown.map((p) => <Row key={p.id} p={p} onHost={() => onHost(p)} onRetry={() => void retry(p)} onRemove={() => setRemoving(p)} />)}
      </div>
      {status && (
        <footer className="footer">
          <div role="status" className="footer-status">{status}</div>
        </footer>
      )}
      {removing && (
        <ConfirmDialog title={`Remove ${removing.name}?`} yes="Remove project" no="Cancel"
          onYes={() => void remove(removing)} onNo={() => setRemoving(null)}>
          This deletes the project's folder, with its copy of the video.
        </ConfirmDialog>
      )}
    </>
  );
}

function Row({ p, onHost, onRetry, onRemove }: { p: Project; onHost: () => void; onRetry: () => void; onRemove: () => void }) {
  const note = p.state === "copying" ? ["Making playback copy", "var(--muted)"]
    : p.state === "unreadable" ? ["Can't read this video", "var(--rec-text)"]
    : p.state === "unfinished" ? ["Playback copy unfinished", "var(--warn)"] : null;
  return (
    <div className="tr" style={COLS}>
      <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <span className="thumb" />
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span data-name style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
          {note && <span style={{ fontSize: 12, color: note[1] }}>{note[0]}</span>}
        </span>
      </span>
      <span />
      <span />
      <span className="mono" style={{ color: "var(--text-2)" }}>{length(p.lengthMs)}</span>
      <span style={{ color: "var(--muted)" }}>{p.state === "copying" ? "" : edited(p.editedMs)}</span>
      <span style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
        {p.state === "ready" && (<>
          <button type="button" className="tb" disabled title="The line editor comes with line detection"><Icon name="edit" />Edit</button>
          <button type="button" className="btn" style={{ height: 28 }} onClick={onHost}><Icon name="mic" />Host party</button>
        </>)}
        {p.state === "copying" && (
          <span style={{ display: "flex", alignItems: "center", gap: 8, width: 180, color: "var(--primary)" }}>
            <progress max={100} value={p.percent ?? 0} aria-label="Making playback copy" style={{ flex: 1 }} />
            <span className="mono" style={{ width: 36, textAlign: "right" }}>{p.percent ?? 0}%</span>
          </span>
        )}
        {p.state === "unfinished" && <button type="button" className="btn" style={{ height: 28 }} onClick={onRetry}>Try again</button>}
        {(p.state === "unreadable" || p.state === "unfinished") && <button type="button" className="tb" onClick={onRemove}>Remove</button>}
      </span>
    </div>
  );
}
