import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Empty } from "../../components/Empty";
import { bothClicks } from "../../components/doubleClick";
import { SearchField } from "../../components/Field";
import { NameResize, nameColumns, useNameWidth } from "../../components/NameColumn";
import { SortHead, sorted, useSort } from "../../components/SortHead";
import { Glow } from "../../components/Glow";
import { Icon } from "../../components/Icon";
import { StatusBar, errors } from "../../components/StatusBar";
import { Menu, under, type MenuItem, type MenuPlace } from "../../components/Menu";
import { nextRow } from "../../components/nextRow";
import { useKept, type Kept } from "../../components/kept";
import { found } from "../../components/search";
import { NameDialog } from "../../components/NameDialog";
import { shortPath } from "../../components/shortPath";
import { useNotify } from "../notifications/NotifyContext";
import { WatchDialog } from "./WatchDialog";
import type { DubbedVideo, VideosPort } from "../../ports";
import { dateTime, length, size } from "../projects/format";
import { t, tAround, reason } from "../../language";

/** The cast as it's read. An export keeps "Original voice" in English, in its folders' names (`ORIGINAL_VOICE` in the core). */
const cast = (v: DubbedVideo) => v.voices.map((x) => x.replace(/, Original voice$/, `, ${t("common.original_voice")}`)).join("; ");

/** Whether there is a video to play. */
const plays = (v: DubbedVideo) => !!v.video && !v.missing;

/** Cast, then as in Projects. */
export const cols = (name: number | null) => nameColumns(name, [[90, 0.65], 60, 60, 136]);

/** H1 Library (was Dubbed videos, DUB-51): what you exported on this computer, newest first (DUB-29). */
export function VideosView({ videos, kept, exports = 0, watch, onWatched, onRemoved }: {
  videos?: VideosPort;
  /** The search and the scroll position, while another page is open. */
  kept?: Kept;
  /** How many exports have ended: each is a new video. */
  exports?: number;
  /** The folder of a video to play right away, from the notification that it was exported. */
  watch?: string | null; onWatched?: () => void;
  /** One was deleted, its folder says which. */
  onRemoved?: (folder: string) => void;
}) {
  const [rows, setRows] = useState<DubbedVideo[] | null>(null);
  const [asked, setAsked] = useState<DubbedVideo | null>(null);
  // Search by name or cast; rename in the list (Jakub, 17 Dec 16:07).
  const { query, setQuery, scroll } = useKept(kept, rows && rows.length);
  const [renaming, setRenaming] = useState<DubbedVideo | null>(null);
  const [sort, sortBy] = useSort("library");
  const [nameWidth, setNameWidth] = useNameWidth("library");
  const grid = cols(nameWidth);
  const shown = sorted((rows ?? []).filter((v) => found(query, v.project, cast(v))), sort, (v) => v.project, (v) => v.dubbedMs);
  const [watching, setWatching] = useState<DubbedVideo | null>(null);
  // Previous and Next go through the list as it's shown (Jakub, 22 Dec 06:27).
  const at = shown.findIndex((v) => v.folder === watching?.folder);
  // One that left the list (its file is gone, or it was deleted) is where it was: the next one has its place (DUB-217).
  const place = useRef(0);
  if (at >= 0) place.current = at;
  const before = shown.slice(0, place.current).reverse().filter(plays);
  const after = shown.slice(at < 0 ? place.current : at + 1).filter(plays);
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
    setProblem("");
    // The double-click selected the word under it.
    getSelection()?.removeAllRanges();
    if (!v.video) notify({ kind: "info", title: t("library.has_no_video", { name: v.project }), key: "no video" });
    else if (v.missing || !(await playFirst([v]))) notify({ kind: "info", title: t("library.missing", { name: v.project }), key: "no video" });
  };
  const [menu, setMenu] = useState<({ v: DubbedVideo } & MenuPlace) | null>(null);
  // By right-click or ⋯ (Jakub, 17 Dec 16:06). Rename first, then Play (DUB-80), then Reveal in File Explorer, named as in Projects
  // (Jakub, 20 Dec 13:54), then Delete alone after the divider (Jakub, 20 Dec 21:05).
  const items = (v: DubbedVideo): MenuItem[] => [
    { label: t("common.rename"), icon: "rename", onSelect: () => { setProblem(""); setRenaming(v); } },
    { label: t("common.play"), icon: "play", disabled: !plays(v), onSelect: () => void play(v) },
    { label: t("common.reveal"), icon: "folder", onSelect: () => void reveal(v) },
    { label: t("common.delete"), icon: "trash", onSelect: () => ask(v), danger: true },
  ];
  const [problem, setProblem] = useState("");
  const ask = (v: DubbedVideo) => { setProblem(""); setAsked(v); };
  const reveal = async (v: DubbedVideo) => {
    setProblem("");
    // Its folder, as Projects does: there is one also without a video (Jakub, 26 Dec 10:52).
    try { await videos!.show(v.folder); } catch (e) { setProblem(t("library.cant_reveal", { reason: reason(e) })); }
  };
  // For good: its folder and everything in it (Jakub, 17 Dec 15:49).
  const remove = async (v: DubbedVideo) => {
    setAsked(null);
    try {
      await videos!.remove(v.folder);
      nextRow(v.folder);
      onRemoved?.(v.folder);
      setRows((r) => r?.filter((x) => x.folder !== v.folder) ?? null);
    } catch (e) {
      setProblem(t("library.cant_delete", { name: v.project, reason: reason(e) }));
      // Some of it may be gone.
      void videos!.list().then(setRows, () => {});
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
  }, [videos, watch, exports]);
  // Files are moved and deleted in another window.
  useEffect(() => {
    const again = () => void videos?.list().then(setRows, () => {});
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [videos]);
  return (
    <>
      <Glow />
      <h1 className="sr">{t("library.title")}</h1>
      <div className="under-head"><SearchField label={t("library.search")} value={query} onChange={setQuery} disabled={!rows?.length} /></div>
      <div className="scroll" {...scroll}>
        <div role="table" aria-label={t("library.title")} className="card table">
          <div role="row" className="th" style={grid}>
            <span role="columnheader" style={{ position: "relative" }}><SortHead by="name" title={t("common.name")} sort={sort} onSort={sortBy} /><NameResize value={nameWidth} onChange={setNameWidth} /></span><span role="columnheader">{t("common.cast")}</span><span role="columnheader" className="c-mid">{t("common.length")}</span><span role="columnheader" className="c-num">{t("common.size")}</span><span role="columnheader" className="c-mid"><SortHead by="date" title={t("library.saved")} sort={sort} onSort={sortBy} /></span><span role="columnheader"><span className="sr">{t("library.actions")}</span></span>
          </div>
          {rows?.length === 0 && <Empty icon="library" title={t("library.empty")}>{t("library.empty_text")}</Empty>}
          {!!rows?.length && !shown.length && <Empty icon="search">{t("library.none_with", { q: query.trim() })}</Empty>}
          {shown.map((v) => (
            <div key={`${v.folder}-${v.dubbedMs}`} role="row" className="tr" style={grid} data-open={plays(v) || undefined}
              data-row={v.folder} onContextMenu={(e) => { e.preventDefault(); setMenu({ v, x: e.clientX, y: e.clientY }); }}
              // A double-click anywhere but the buttons plays it, as in Projects (Jakub, 22 Dec 19:43).
              onDoubleClick={(e) => { if (bothClicks(e) && !(e.target as HTMLElement).closest("button")) void play(v); }}>
              <span role="cell" className="cell-name">
                {plays(v) ? <Picture url={v.pictureUrl ?? null} /> : <span className="thumb no-video"><Icon name="no-video" size={20} /></span>}
                <span className="b cut" data-name title={v.project}>{v.project}</span>
              </span>
              <span role="cell" className="cut" title={cast(v)} style={{ color: "var(--text2)" }}>{cast(v)}</span>
              <span role="cell" className="mono c-mid">{length(v.lengthMs)}</span>
              <span role="cell" className="mono c-num">{size(v.sizeBytes)}</span>
              <span role="cell" className="c-mid" style={{ color: "var(--text2)" }}>{dateTime(v.dubbedMs)}</span>
              <span role="cell" className="cell-act tight">
                {/* Off, not hidden, without a video (Jakub, 26 Dec: "disable the watch button instead of hiding it"). */}
                <button type="button" className="tp" aria-label={t("common.play_name", { name: v.project })} title={t("common.play")} disabled={!plays(v)} onClick={() => void play(v)}><Icon name="play" /></button>
                <button type="button" className="tp" aria-label={t("common.delete_name", { name: v.project })} title={t("common.delete")} onClick={() => ask(v)}><Icon name="trash" /></button>
                <button type="button" className="tp" aria-label={t("common.more_name", { name: v.project })} aria-haspopup="menu" title={t("common.more")}
                  onClick={(e) => setMenu({ v, ...under(e.currentTarget) })}><Icon name="more" /></button>
              </span>
            </div>
          ))}
        </div>
      </div>
      {menu && <Menu label={t("common.actions", { name: menu.v.project })} at={menu} items={items(menu.v)} onClose={() => setMenu(null)} />}
      {watching && videos && (
        <WatchDialog video={watching} videos={videos} previous={goTo(before)} next={goTo(after)} onClose={() => setWatching(null)} />
      )}
      {renaming && videos && (
        <NameDialog title={t("common.rename_name", { name: renaming.project })} label={t("common.name")} value={renaming.project} yes={t("common.rename")} onClose={() => setRenaming(null)}
          save={async (name) => {
            await videos.rename(renaming.folder, name);
            setRows((r) => r?.map((x) => (x.folder === renaming.folder ? { ...x, project: name.trim() } : x)) ?? null);
          }} />
      )}
      <StatusBar messages={errors(problem)} />
      {asked && (
        <ConfirmDialog kind="delete" title={tAround("library.delete_title", "name", asked.project)} yes={t("common.delete")} no={t("common.cancel")} onYes={() => void remove(asked)} onNo={() => setAsked(null)}>
          {t("library.delete_text", { folder: shortPath(asked.folder) })}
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
