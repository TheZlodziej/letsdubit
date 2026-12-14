import { Icon } from "../../components/Icon";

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
