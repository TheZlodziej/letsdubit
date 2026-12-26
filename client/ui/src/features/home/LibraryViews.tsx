import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Empty } from "../../components/Empty";
import { bothClicks } from "../../components/doubleClick";
import { SearchField } from "../../components/Field";
import { NameResize, nameColumns, useNameWidth } from "../../components/NameColumn";
import { SortHead, sorted, useSort } from "../../components/SortHead";
import { Glow } from "../../components/Glow";
import { Icon } from "../../components/Icon";
import { StatusBar, errors } from "../../components/StatusBar";
import { Menu, type MenuItem } from "../../components/Menu";
import { NameDialog } from "../../components/NameDialog";
import { shortPath } from "../../components/shortPath";
import { useNotify } from "../notifications/NotifyContext";
import { WatchDialog } from "./WatchDialog";
import type { DubbedVideo, VideosPort } from "../../ports";
import { dateTime, length, size } from "../projects/format";

/** Whether there is a video to play. */
const plays = (v: DubbedVideo) => !!v.video && !v.missing;

/** Cast, then as in Projects. */
export const cols = (name: number | null) => nameColumns(name, [[90, 0.65], 60, 60, 136]);

/** H1 Library (was Dubbed videos, DUB-51): what you exported on this computer, newest first (DUB-29). */
export function VideosView({ videos, watch, onWatched }: {
  videos?: VideosPort;
  /** The folder of a video to play right away, from the notification that it was exported. */
  watch?: string | null; onWatched?: () => void;
}) {
  const [rows, setRows] = useState<DubbedVideo[] | null>(null);
  const [asked, setAsked] = useState<DubbedVideo | null>(null);
  // Search by name or cast; rename in the list (Jakub, 17 Dec 16:07).
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<DubbedVideo | null>(null);
  const q = query.trim().toLowerCase();
  const [sort, sortBy] = useSort("library");
  const [nameWidth, setNameWidth] = useNameWidth("library");
  const grid = cols(nameWidth);
  const found = (rows ?? []).filter((v) => !q || v.project.toLowerCase().includes(q) || v.voices.some((x) => x.toLowerCase().includes(q)));
  const shown = sorted(found, sort, (v) => v.project, (v) => v.dubbedMs);
  const [watching, setWatching] = useState<DubbedVideo | null>(null);
  // Previous and Next go through the list as it's shown (Jakub, 22 Dec 06:27).
  const at = shown.findIndex((v) => v.folder === watching?.folder);
  const before = shown.slice(0, Math.max(0, at)).reverse().filter(plays);
  const after = at < 0 ? [] : shown.slice(at + 1).filter(plays);
  const notify = useNotify();
  /** Plays the first of them whose file is there; the list can be older than what happened to a file. */
  const playFirst = async (some: DubbedVideo[]) => {
    for (const v of some) {
      if ((await videos!.url(v.folder).catch(() => "")) !== null) { setWatching(v); return true; }
      setRows((r) => r?.map((x) => (x.folder === v.folder ? { ...x, missing: true } : x)) ?? null);
    }
    return false;
  };
  const goTo = (some: DubbedVideo[]) => (some.length ? () => void playFirst(some) : undefined);
  // One without a video says so in a notification (Jakub, 26 Dec 10:54).
  const play = async (v: DubbedVideo) => {
    // The double-click selected the word under it.
    getSelection()?.removeAllRanges();
    if (!v.video) notify({ kind: "info", title: `${v.project} has no video`, text: "It was exported without the dubbed video.", key: "no video" });
    else if (v.missing || !(await playFirst([v]))) notify({ kind: "info", title: "Can't find the video", text: `${v.project} may have been moved or deleted.`, key: "no video" });
  };
  const [menu, setMenu] = useState<{ v: DubbedVideo; x: number; y: number } | null>(null);
  // By right-click or ⋯ (Jakub, 17 Dec 16:06). Rename first, then Play (DUB-80), then Reveal in File Explorer, named as in Projects
  // (Jakub, 20 Dec 13:54), then Delete alone after the divider (Jakub, 20 Dec 21:05).
  const items = (v: DubbedVideo): MenuItem[] => [
    { label: "Rename", icon: "rename", onSelect: () => setRenaming(v) },
    { label: "Play", icon: "play", disabled: !plays(v), onSelect: () => void play(v) },
    { label: "Reveal in File Explorer", icon: "folder", onSelect: () => void reveal(v) },
    { label: "Delete", icon: "trash", onSelect: () => setAsked(v), danger: true },
  ];
  const [problem, setProblem] = useState("");
  const reveal = async (v: DubbedVideo) => {
    setProblem("");
    // Its folder, as Projects does: there is one also without a video (Jakub, 26 Dec 10:52).
    try { await videos!.show(v.folder); } catch (e) { setProblem(String(e)); }
  };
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
  // Read again for a video to play: one exported since isn't in the list yet (DUB-127).
  useEffect(() => {
    let live = true;
    if (!videos) { setRows([]); return; }
    videos.list().then((v) => {
      if (!live) return;
      setRows(v);
      if (!watch) return;
      const asked = v.find((x) => x.folder === watch);
      if (asked) void play(asked);
      onWatched?.();
    }, () => { if (live) { setRows((r) => r ?? []); onWatched?.(); } });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos, watch]);
  // Files are moved and deleted in another window.
  useEffect(() => {
    const again = () => void videos?.list().then(setRows, () => {});
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [videos]);
  return (
    <>
      <Glow />
      <h1 className="sr">Library</h1>
      <div className="under-head"><SearchField label="Search library" value={query} onChange={setQuery} disabled={!rows?.length} /></div>
      <div className="scroll">
        <div role="table" aria-label="Library" className="card table">
          <div role="row" className="th" style={grid}>
            <span role="columnheader" style={{ position: "relative" }}><SortHead by="name" title="Name" sort={sort} onSort={sortBy} /><NameResize value={nameWidth} onChange={setNameWidth} /></span><span role="columnheader">Cast</span><span role="columnheader" className="c-mid">Length</span><span role="columnheader" className="c-num">Size</span><span role="columnheader" className="c-mid"><SortHead by="date" title="Saved" sort={sort} onSort={sortBy} /></span><span role="columnheader"><span className="sr">Actions</span></span>
          </div>
          {rows?.length === 0 && <Empty icon="library" title="No dubbed videos yet">Exported videos show up here.</Empty>}
          {!!rows?.length && !shown.length && <Empty icon="search">No videos with “{query.trim()}”</Empty>}
          {shown.map((v) => (
            <div key={`${v.folder}-${v.dubbedMs}`} role="row" className="tr" style={grid} data-open={plays(v) || undefined}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ v, x: e.clientX, y: e.clientY }); }}
              // A double-click anywhere but the buttons plays it, as in Projects (Jakub, 22 Dec 19:43).
              onDoubleClick={(e) => { if (bothClicks(e) && !(e.target as HTMLElement).closest("button")) void play(v); }}>
              <span role="cell" className="cell-name">
                {plays(v) ? <Picture url={v.pictureUrl ?? null} /> : <span className="thumb no-video"><Icon name="no-video" size={20} /></span>}
                <span className="b cut" data-name title={v.project}>{v.project}</span>
              </span>
              <span role="cell" className="cut" title={v.voices.join("; ")} style={{ color: "var(--text2)" }}>{v.voices.join("; ")}</span>
              <span role="cell" className="mono c-mid">{length(v.lengthMs)}</span>
              <span role="cell" className="mono c-num">{size(v.sizeBytes)}</span>
              <span role="cell" className="c-mid" style={{ color: "var(--text2)" }}>{dateTime(v.dubbedMs)}</span>
              <span role="cell" className="cell-act tight">
                {/* Off, not hidden, without a video (Jakub, 26 Dec: "disable the watch button instead of hiding it"). */}
                <button type="button" className="tp" aria-label={`Play ${v.project}`} title="Play" disabled={!plays(v)} onClick={() => void play(v)}><Icon name="play" /></button>
                <button type="button" className="tp" aria-label={`Delete ${v.project}`} title="Delete" onClick={() => setAsked(v)}><Icon name="trash" /></button>
                <button type="button" className="tp" aria-label={`More for ${v.project}`} aria-haspopup="menu" title="More"
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ v, x: r.right - 210, y: r.bottom + 4 }); }}><Icon name="more" /></button>
              </span>
            </div>
          ))}
        </div>
      </div>
      {menu && <Menu label={`${menu.v.project} actions`} at={menu} items={items(menu.v)} onClose={() => setMenu(null)} />}
      {watching && videos && (
        <WatchDialog video={watching} videos={videos} previous={goTo(before)} next={goTo(after)} onClose={() => setWatching(null)} />
      )}
      {renaming && videos && (
        <NameDialog title={`Rename ${renaming.project}`} label="Name" value={renaming.project} yes="Rename" onClose={() => setRenaming(null)}
          save={async (name) => {
            await videos.rename(renaming.folder, name);
            setRows((r) => r?.map((x) => (x.folder === renaming.folder ? { ...x, project: name.trim() } : x)) ?? null);
          }} />
      )}
      <StatusBar messages={errors(problem)} />
      {asked && (
        <ConfirmDialog kind="delete" title={["Delete ", asked.project, "?"]} yes="Delete" no="Cancel" onYes={() => void remove(asked)} onNo={() => setAsked(null)}>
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
