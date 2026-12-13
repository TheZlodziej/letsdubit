import { Icon } from "../../components/Icon";

/** H1 Projects. Projects arrive with DUB-6; until then the list is empty. */
export function ProjectsView({ onHost }: { onHost: () => void }) {
  return (
    <>
      <h1 className="phd">Projects</h1>
      <div className="toolbar">
        <div style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
          <input className="fld" type="search" aria-label="Search projects" placeholder="Search" style={{ paddingLeft: 30 }} disabled />
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={onHost}><Icon name="mic" size={14} />Host a party</button>
        <button type="button" className="btn pri" disabled title="Coming with video import"><Icon name="plus" />New project</button>
      </div>
      <div className="th" style={{ gridTemplateColumns: "minmax(0, 2.4fr) 120px 70px 80px 100px 200px" }}>
        <span>Name</span><span>Characters</span><span>Lines</span><span>Length</span><span>Edited</span><span />
      </div>
      <div className="empty">
        <strong>No projects yet</strong>
        <span>A project is a video with its lines and characters. You can still host a party now.</span>
      </div>
    </>
  );
}

/** H1 Dubbed videos (filled by DUB-14). */
export function VideosView() {
  return (
    <>
      <h1 className="phd">Dubbed videos</h1>
      <div className="th" style={{ gridTemplateColumns: "minmax(0, 2.4fr) minmax(0, 1.6fr) 80px 110px 200px" }}>
        <span>Name</span><span>Cast</span><span>Length</span><span>Dubbed</span><span />
      </div>
      <div className="empty">
        <strong>No dubbed videos yet</strong>
        <span>Finished parties show up here.</span>
      </div>
    </>
  );
}

/** H1 Join a party (joining from the desktop app arrives with DUB-5). */
export function JoinView() {
  return (
    <>
      <h1 className="phd">Join a party</h1>
      <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 12, maxWidth: 360 }}>
        <label className="ilb" htmlFor="code" style={{ margin: 0 }}>Lobby code</label>
        <input id="code" className="fld mono" placeholder="KXR-428" disabled style={{ height: 40, fontSize: 18, letterSpacing: "0.08em" }} />
        <button type="button" className="btn pri" disabled style={{ justifyContent: "center", height: 34 }}><Icon name="join" />Join</button>
      </div>
    </>
  );
}
