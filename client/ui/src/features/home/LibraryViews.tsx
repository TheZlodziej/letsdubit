import { Icon } from "../../components/Icon";

/** H1 Projects. Projects arrive with DUB-6; until then the list is empty. */
export function ProjectsView() {
  return (
    <>
      <h1 className="phd">Projects</h1>
      <div className="toolbar">
        <div style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
          <input className="fld" type="search" aria-label="Search projects" placeholder="Search" style={{ paddingLeft: 30 }} disabled />
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn pri" disabled title="Coming with video import"><Icon name="plus" />New project</button>
      </div>
      <div className="th" style={{ gridTemplateColumns: "minmax(0, 2.4fr) 120px 70px 80px 100px 200px" }}>
        <span>Name</span><span>Characters</span><span>Lines</span><span>Length</span><span>Edited</span><span />
      </div>
      <div className="empty">
        <strong>No projects yet</strong>
        <span>A project is a video with its lines and characters.</span>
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
