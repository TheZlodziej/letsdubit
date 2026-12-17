import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import type { DubbedVideo, VideosPort } from "../../ports";
import { edited, length } from "../projects/format";

const COLS = "minmax(0, 2.4fr) minmax(0, 1.6fr) 80px 110px 200px";

/** H1 Dubbed videos: what you exported on this computer, newest first (DUB-29). */
export function VideosView({ videos }: { videos?: VideosPort }) {
  const [rows, setRows] = useState<DubbedVideo[] | null>(null);
  useEffect(() => {
    let live = true;
    if (!videos) { setRows([]); return; }
    videos.list().then((v) => live && setRows(v), () => live && setRows([]));
    return () => { live = false; };
  }, [videos]);
  return (
    <>
      <h1 className="phd">Dubbed videos</h1>
      <div className="th" style={{ gridTemplateColumns: COLS }}>
        <span>Name</span><span>Cast</span><span>Length</span><span>Dubbed</span><span />
      </div>
      {rows && rows.length === 0 && (
        <div className="empty">
          <strong>No dubbed videos yet</strong>
          <span>Finished parties show up here.</span>
        </div>
      )}
      {rows && rows.length > 0 && (
        <div role="table" aria-label="Dubbed videos" className="tbl">
          {rows.map((v) => (
            <div key={`${v.folder}-${v.dubbedMs}`} role="row" className="tr" style={{ gridTemplateColumns: COLS }}>
              <span role="cell" className="ed-cut" style={{ fontWeight: 500 }}>{v.project}</span>
              <span role="cell" className="ed-cut" style={{ color: "var(--text-2)" }}>{v.voices.join("; ")}</span>
              <span role="cell" className="mono">{length(v.lengthMs)}</span>
              <span role="cell" style={{ color: "var(--text-2)" }}>{edited(v.dubbedMs)}</span>
              <span role="cell" style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="tb" aria-label={`Show ${v.project} in folder`} title="Show in folder"
                  onClick={() => videos?.show(v.video ?? v.folder)}><Icon name="folder" />Show in folder</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
