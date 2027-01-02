// Notifications on a phone (DUB-197): on top of the video, each with a close button, and then under the bell (Jakub, 2 Jan:
// "I think notification on phone should appear on top of the video").
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { Drawer } from "../../components/phone/Drawer";
import { Scroll } from "../../components/phone/Scroll";
import { Empty } from "../../components/Empty";
import { Icon } from "../../components/Icon";
import { t } from "../../language";
import { byRank, kindOf, type Message } from "../../components/StatusBar";
import { FILTERS, NoteList, useList, useTimeUp } from "./Notifications";
import { createNotes, matches, type Filter, type Notes } from "./notes";

const Context = createContext<{ notes: Notes; /** The screen that is open. */ at?: string }>({ notes: createNotes() });
/** The notifications every phone screen shows. */
export const PhoneNotesProvider = Context.Provider;

/** As many at once; the others wait until one is gone. */
const MOST = 2;

/** What the screen has to say and what just happened, problems first. Every one can be closed (Jakub, 2 Jan: "The status on
 *  phone cannot be closed so they take part of the screen too") and is then under the bell. One that was solved and
 *  happens again is shown again. `quiet`: during a take only problems. `told`: the keys of notifications that the screen says itself. */
export function PhoneMessages({ messages, quiet, told = [] }: { messages: Message[]; quiet: boolean; told?: string[] }) {
  const { notes, at } = useContext(Context);
  const list = useList(notes);
  const [closed, setClosed] = useState<string[]>([]);
  const ids = messages.map((m, i) => `${m.kind} ${m.id ?? (typeof m.text === "string" ? m.text : i)}`);
  useLayoutEffect(() => { if (closed.some((id) => !ids.includes(id))) setClosed(closed.filter((id) => ids.includes(id))); });
  const all = [
    ...messages.map((m, i) => {
      const close = () => {
        setClosed((was) => [...was, ids[i]]);
        if (typeof m.text === "string") notes.add({ kind: m.kind, title: m.text, key: `closed ${ids[i]}` }, true);
      };
      return { ...m, id: ids[i], close, over: close };
    }).filter((m) => !closed.includes(m.id)),
    ...list.filter((n) => !n.read && !n.quiet && !told.includes(n.key ?? "")).map((n): Shown => {
      const run = n.action && (() => { notes.read(n.id); n.action!.run(); });
      // Not to the screen it's on, and nowhere during a take.
      return { id: `note ${n.id}`, kind: n.kind, text: n.title, action: run && !quiet && n.opens !== at ? { label: n.action!.label, run } : undefined, close: () => notes.read(n.id), over: () => notes.hide(n.id) };
    }),
  ].filter((m) => !quiet || byRank(m, INFO) < 0).sort(byRank);
  if (!all.length) return null;
  return <div className="ph-msgs">{all.map((m, i) => <PhoneMessage key={m.id} message={m} under={i >= MOST} />)}</div>;
}
const INFO = { kind: "info" } as const;

interface Shown extends Message { id: string; close: () => void; /** Its time is over. */ over: () => void }

function PhoneMessage({ message: m, under }: { message: Shown; under: boolean }) {
  useTimeUp(m.kind, !!m.stays, m.over);
  if (under) return null;
  const [icon, colour] = kindOf(m.kind);
  return (
    <div className="ph-msg" data-kind={m.kind} role={m.kind === "err" ? "alert" : "status"}>
      <span className="row" style={{ color: `var(${colour})` }}><Icon name={icon} size={18} /></span><span className="grow">{m.text}</span>{m.extra}
      {m.action && <button type="button" className="ph-try" onClick={m.action.run}>{m.action.label}</button>}
      <button type="button" className="ph-sq" aria-label={t("notes.dismiss")} title={t("notes.dismiss")} onClick={m.close}><Icon name="close" size={18} /></button>
    </div>
  );
}

/** Its dot is red with an unread error. */
export function PhoneBell({ disabled, onOpen }: { disabled: boolean; onOpen: () => void }) {
  const { notes } = useContext(Context);
  const list = useList(notes);
  const fresh = list.filter((n) => !n.read);
  return (
    <span className="bell">
      <button type="button" className="ph-ib" aria-label={fresh.length ? t("notes.title_new", { n: fresh.length }) : t("notes.title")} title={t("notes.title")} aria-haspopup="dialog" disabled={disabled} onClick={onOpen}><Icon name="bell" size={22} /></button>
      {fresh.length > 0 && <span className="ph-bell-dot" data-error={fresh.some((n) => n.kind === "err") || undefined} aria-hidden="true" />}
    </span>
  );
}

export function PhoneNotes({ onClose }: { onClose: () => void }) {
  const { notes } = useContext(Context);
  const list = useList(notes);
  // Seen in the list, they aren't over the screen any more.
  useLayoutEffect(() => { if (list.some((n) => !n.quiet)) notes.hide(); }, [list, notes]);
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  const shown = list.filter((n) => matches(n, filter));
  return (
    <Drawer label={t("notes.title")} closeName={t("notes.close")} className="ph-notes" onClose={onClose} top={<>
      <div className="ph-head">
        <h2 className="h2 grow">{t("notes.title")}</h2>
        {list.some((n) => !n.read) && <button type="button" className="ph-sq" aria-label={t("notes.read_all")} title={t("notes.read_all")} onClick={notes.readAll}><Icon name="check" size={20} /></button>}
        {list.length > 0 && <button type="button" className="ph-sq" aria-label={t("notes.clear")} title={t("notes.clear")} onClick={notes.clear}><Icon name="trash" size={20} /></button>}
      </div>
      {list.length > 0 && (
        <Scroll across role="group" aria-label={t("notes.show")}>
          {FILTERS.map(([id, text]) => <button key={id} type="button" className="ph-chip" aria-pressed={id === filter} onClick={() => setFilter(id)}>{t(text)}</button>)}
        </Scroll>
      )}
    </>}>
      {shown.length === 0 ? <Empty icon="bell">{t("notes.none")}</Empty> : <NoteList shown={shown} notes={notes} now={now} done={onClose} />}
    </Drawer>
  );
}
