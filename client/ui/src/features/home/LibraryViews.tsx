import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { Menu, type MenuItem } from "../../components/Menu";
import { NameDialog } from "../../components/NameDialog";
import { shortPath } from "../../components/shortPath";
import { WatchDialog } from "./WatchDialog";
import type { DubbedVideo, VideosPort } from "../../ports";
import { dateTime, length, size } from "../projects/format";

const COLS = "minmax(0, 2.4fr) minmax(0, 1.6fr) 64px 72px 128px 104px";

/** H1 Library (was Dubbed videos, DUB-51): what you exported on this computer, newest first (DUB-29). */
export function VideosView({ videos }: { videos?: VideosPort }) {
  const [rows, setRows] = useState<DubbedVideo[] | null>(null);
  const [asked, setAsked] = useState<DubbedVideo | null>(null);
  // Search by name or cast; rename in the list (Jakub, 17 Dec 16:07).
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<DubbedVideo | null>(null);
  const q = query.trim().toLowerCase();
  const shown = (rows ?? []).filter((v) => !q || v.project.toLowerCase().includes(q) || v.voices.some((x) => x.toLowerCase().includes(q)));
  const [watching, setWatching] = useState<DubbedVideo | null>(null);
  // Previous and Next go through the list as it's shown (Jakub, 22 Dec 06:27).
  const playable = shown.filter((v) => v.video);
  const at = playable.findIndex((v) => v.folder === watching?.folder);
  const goTo = (v?: DubbedVideo) => v && (() => setWatching(v));
  const [menu, setMenu] = useState<{ v: DubbedVideo; x: number; y: number } | null>(null);
  // By right-click or ⋯ (Jakub, 17 Dec 16:06). Rename first, then Play (DUB-80), then Reveal in File Explorer, named as in Projects
  // (Jakub, 20 Dec 13:54), then Delete alone after the divider (Jakub, 20 Dec 21:05).
  const items = (v: DubbedVideo): MenuItem[] => [
    { label: "Rename", icon: "rename", onSelect: () => setRenaming(v) },
    ...(v.video ? [{ label: "Play", icon: "play" as const, onSelect: () => setWatching(v) }] : []),
    { label: "Reveal in File Explorer", icon: "folder", onSelect: () => videos?.show(v.video ?? v.folder) },
    { label: "Delete", icon: "trash", onSelect: () => setAsked(v), danger: true },
  ];
  const [problem, setProblem] = useState("");
  // For good: its folder and everything in it (Jakub, 17 Dec 15:49).
  const remove = async (v: DubbedVideo) => {
    setAsked(null);
    try {
      await videos!.remove(v.folder);
      setRows((r) => r?.filter((x) => x.folder !== v.folder) ?? null);
    } catch (e) {
      setProblem(String(e));
    }
  };
  useEffect(() => {
    let live = true;
    if (!videos) { setRows([]); return; }
    videos.list().then((v) => live && setRows(v), () => live && setRows([]));
    return () => { live = false; };
  }, [videos]);
  return (
    <>
      <h1 className="phd">Library</h1>
      <div className="toolbar">
        <div style={{ position: "relative", width: 260 }}>
          <span style={{ position: "absolute", left: 8, top: 7, color: "var(--muted)" }}><Icon name="search" /></span>
          <input className="fld" type="search" aria-label="Search library" placeholder="Search" style={{ paddingLeft: 30 }}
            value={query} onChange={(e) => setQuery(e.target.value)} disabled={!rows?.length} />
        </div>
      </div>
      <div className="th" style={{ gridTemplateColumns: COLS }}>
        <span>Name</span><span>Cast</span><span className="c-mid">Length</span><span className="c-num">Size</span><span className="c-mid">Saved</span><span />
      </div>
      {rows && rows.length === 0 && (
        <div className="empty">
          <strong>No dubbed videos yet</strong>
          <span>Finished parties show up here.</span>
        </div>
      )}
      {rows && rows.length > 0 && (
        <div role="table" aria-label="Library" className="tbl">
          {shown.map((v) => (
            <div key={`${v.folder}-${v.dubbedMs}`} role="row" className="tr" style={{ gridTemplateColumns: COLS, cursor: v.video ? "pointer" : undefined }}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ v, x: e.clientX, y: e.clientY }); }}
              // A click anywhere but the buttons plays it (Jakub, 22 Dec 06:26).
              onClick={(e) => { if (v.video && !(e.target as HTMLElement).closest("button")) setWatching(v); }}>
              <span role="cell" style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <Picture url={v.pictureUrl ?? null} />
                <span className="ed-cut" data-name title={v.project} style={{ fontWeight: 500 }}>{v.project}</span>
              </span>
              <span role="cell" className="ed-cut" title={v.voices.join("; ")} style={{ color: "var(--text-2)" }}>{v.voices.join("; ")}</span>
              <span role="cell" className="mono c-mid" style={{ color: "var(--text-2)" }}>{length(v.lengthMs)}</span>
              <span role="cell" className="mono c-num" style={{ color: "var(--text-2)" }}>{size(v.sizeBytes)}</span>
              <span role="cell" className="c-mid" style={{ color: "var(--text-2)" }}>{dateTime(v.dubbedMs)}</span>
              <span role="cell" style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
                {v.video && <button type="button" className="tp" aria-label={`Play ${v.project}`} title="Play" onClick={() => setWatching(v)}><Icon name="play" /></button>}
                <button type="button" className="tp" aria-label={`Delete ${v.project}`} title="Delete" onClick={() => setAsked(v)}><Icon name="trash" /></button>
                <button type="button" className="tp" aria-label={`More for ${v.project}`} aria-haspopup="menu" title="More"
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ v, x: r.right - 210, y: r.bottom + 4 }); }}><Icon name="more" /></button>
              </span>
            </div>
          ))}
        </div>
      )}
      {menu && <Menu label={`${menu.v.project} actions`} at={menu} items={items(menu.v)} onClose={() => setMenu(null)} />}
      {watching && videos && (
        <WatchDialog key={watching.folder} name={watching.project} url={() => videos.url(watching.folder)}
          onPrevious={goTo(playable[at - 1])} onNext={goTo(playable[at + 1])} onClose={() => setWatching(null)} />
      )}
      {renaming && videos && (
        <NameDialog title={`Rename ${renaming.project}`} label="Name" value={renaming.project} yes="Rename" onClose={() => setRenaming(null)}
          save={async (name) => {
            await videos.rename(renaming.folder, name);
            setRows((r) => r?.map((x) => (x.folder === renaming.folder ? { ...x, project: name.trim() } : x)) ?? null);
          }} />
      )}
      {problem && <div role="status" style={{ padding: "8px 12px", color: "var(--rec-text)" }}>{problem}</div>}
      {asked && (
        <ConfirmDialog title={`Delete ${asked.project}?`} yes="Delete" no="Cancel" onYes={() => void remove(asked)} onNo={() => setAsked(null)}>
          {`This deletes ${shortPath(asked.folder)} and everything in it from your computer. It can't be undone.`}
        </ConfirmDialog>
      )}
    </>
  );
}

/** The video's picture, or an empty frame when there is none (Jakub, 17 Dec 15:17). */
function Picture({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  return url && !broken ? <img className="thumb" src={url} alt="" onError={() => setBroken(true)} /> : <span className="thumb" />;
}
