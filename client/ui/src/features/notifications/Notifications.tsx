import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Empty } from "../../components/Empty";
import { Icon } from "../../components/Icon";
import { arrowsPick, radio } from "../../components/radios";
import { kindOf, type MessageKind } from "../../components/StatusBar";
import { ago, matches, type Filter, type Note, type Notes } from "./notes";
import { t } from "../../language";

export const useList = (notes: Notes) => useSyncExternalStore(notes.subscribe, notes.list);

/** How long good news and information stay on screen, counted while the app or page is in use: one that comes while
 *  you're in another window is still there when you're back (DUB-138). Warnings and errors stay until they're closed. */
const POP_MS = 5000;
const stays = (kind: MessageKind) => ["err", "warn", "lost", "back", "work"].includes(kind);

const inUse = () => !document.hidden && document.hasFocus();
function watchUse(listener: () => void) {
  addEventListener("focus", listener);
  addEventListener("blur", listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    removeEventListener("focus", listener);
    removeEventListener("blur", listener);
    document.removeEventListener("visibilitychange", listener);
  };
}

/** Takes a message off the screen once its time is over; `keep` stops the time. */
export function useTimeUp(kind: MessageKind, keep: boolean, onGone: () => void) {
  const gone = useRef(onGone);
  gone.current = onGone;
  const waits = !useSyncExternalStore(watchUse, inUse) || keep || stays(kind);
  useEffect(() => {
    if (waits) return;
    const timer = setTimeout(() => gone.current(), POP_MS);
    return () => clearTimeout(timer);
  }, [waits]);
}

export const FILTERS: [Filter, string][] = [["all", "notes.all"], ["errors", "notes.errors"], ["warnings", "notes.warnings"], ["info", "notes.info"]];

function Tile({ kind }: { kind: MessageKind }) {
  const [icon, colour] = kindOf(kind);
  return <span className="note-icon" style={{ ["--c" as string]: `var(${colour})` }}><Icon name={icon} size={22} /></span>;
}

function Act({ note, notes, done }: { note: Note; notes: Notes; done?: () => void }) {
  if (!note.action) return null;
  const { label, run, disabled } = note.action;
  return <button type="button" className="btn sm" disabled={disabled} onClick={() => { notes.read(note.id); done?.(); run(); }}>{label}</button>;
}

/** The notifications in the bell's list. `done`: one's button was pressed. */
export function NoteList({ shown, notes, now, done }: { shown: Note[]; notes: Notes; now: number; done: () => void }) {
  return (
    <ul className="notes-list tight">
      {shown.map((n) => (
        <li key={n.id} className="note" data-new={!n.read || undefined}>
          <Tile kind={n.kind} />
          <div className="col grow">
            <span className="note-title">{n.title}{!n.read && <span className="note-new" role="img" aria-label={t("notes.new")} />}</span>
            {n.text && <span className="note-text">{n.text}</span>}
            <span className="lbl">{ago(n.at, now)}</span>
          </div>
          <Act note={n} notes={notes} done={done} />
        </li>
      ))}
    </ul>
  );
}

/** The bell in the top bar, on every screen, and the list it opens. */
export function Bell({ notes, edge = false }: { notes: Notes; /** No window buttons after it. */ edge?: boolean }) {
  const list = useList(notes);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState(Date.now);
  const box = useRef<HTMLElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const fresh = list.filter((n) => !n.read).length;
  const close = () => { setOpen(false); bell.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    box.current?.focus();
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const away = (e: Event) => { const on = e.target as Node; if (!box.current?.contains(on) && !bell.current?.contains(on)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", key, true);
    return () => { clearInterval(tick); removeEventListener("pointerdown", away, true); removeEventListener("keydown", key, true); };
  }, [open, notes]);
  // Seen in the list, they don't pop up over it, nor once it closes.
  useLayoutEffect(() => { if (open && list.some((n) => !n.quiet)) notes.hide(); }, [open, list, notes]);
  const shown = list.filter((n) => matches(n, filter));
  return (
    <span className="bell">
      <button ref={bell} type="button" className="wc" aria-label={fresh ? t("notes.title_new", { n: fresh }) : t("notes.title")} title={t("notes.title")} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(!open)}><Icon name="bell" size={18} /></button>
      {fresh > 0 && <span className="bell-dot" aria-hidden="true" />}
      {open && (
        <section ref={box} role="dialog" aria-label={t("notes.title")} tabIndex={-1} className="notes" data-edge={edge || undefined}>
          <div className="notes-top tight">
            <h2 className="h2">{t("notes.title")}</h2>
            {fresh > 0 && <button type="button" className="tb" onClick={notes.readAll}><Icon name="check" />{t("notes.read_all")}</button>}
            <button type="button" className="tp" aria-label={t("notes.close")} title={t("common.close")} onClick={close}><Icon name="close" /></button>
          </div>
          <div className="notes-filter">
            <div role="radiogroup" aria-label={t("notes.show")} className="seg" onKeyDown={arrowsPick}>
              {FILTERS.map(([id, text]) => <button key={id} {...radio(id === filter)} onClick={() => setFilter(id)}>{t(text)}</button>)}
            </div>
          </div>
          {shown.length === 0
            ? <Empty icon="bell">{t("notes.none")}</Empty>
            : <NoteList shown={shown} notes={notes} now={now} done={() => setOpen(false)} />}
          {list.length > 0 && <div className="notes-end tight"><button type="button" className="tb" onClick={notes.clear}><Icon name="trash" />{t("notes.clear")}</button></div>}
        </section>
      )}
    </span>
  );
}

/** What just happened on another screen, in the top right corner, the newest first; it stays in the bell's list after. */
export function PopUps({ notes }: { notes: Notes }) {
  const list = useList(notes);
  const shown = list.filter((n) => !n.read && !n.quiet);
  return (
    <div className="pops">
      {/* One under three newer ones has its time too: it doesn't come back after them (DUB-216). */}
      {shown.map((n, i) => <Pop key={n.id} under={i >= 3} note={n} notes={notes} onGone={() => notes.hide(n.id)} />)}
    </div>
  );
}

function Pop({ note, under, notes, onGone }: { note: Note; under: boolean; notes: Notes; onGone: () => void }) {
  const [over, setOver] = useState(false);
  useTimeUp(note.kind, over, onGone);
  if (under) return null;
  return (
    <div className="pop tight" role={note.kind === "err" ? "alert" : "status"} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      <Tile kind={note.kind} />
      <div className="col grow">
        <span className="b pop-title">{note.title}</span>
        {note.text && <span className="note-text">{note.text}</span>}
      </div>
      <Act note={note} notes={notes} />
      <button type="button" className="tp" aria-label={t("notes.dismiss")} title={t("notes.dismiss")} onClick={() => notes.read(note.id)}><Icon name="close" /></button>
    </div>
  );
}
