// Notifications on a phone (DUB-197, Jakub, 27 Dec: "all the notifications should appear under bell icon. no
// notifications in the corner").
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { Drawer } from "../../components/phone/Drawer";
import { Scroll } from "../../components/phone/Scroll";
import { Empty } from "../../components/Empty";
import { Icon } from "../../components/Icon";
import { t } from "../../language";
import { FILTERS, NoteList, useList } from "./Notifications";
import { createNotes, matches, type Filter } from "./notes";

const Context = createContext(createNotes());
/** The notifications every phone screen's bell shows. */
export const PhoneNotesProvider = Context.Provider;

/** Its dot is the only sign of a new one: red with an unread error. */
export function PhoneBell({ disabled, onOpen }: { disabled: boolean; onOpen: () => void }) {
  const notes = useContext(Context);
  const list = useList(notes);
  // They never pop up here, nor once the window gets wider.
  useLayoutEffect(() => { if (list.some((n) => !n.quiet)) notes.hide(); }, [list, notes]);
  const fresh = list.filter((n) => !n.read);
  return (
    <span className="bell">
      <button type="button" className="ph-ib" aria-label={fresh.length ? t("notes.title_new", { n: fresh.length }) : t("notes.title")} title={t("notes.title")} aria-haspopup="dialog" disabled={disabled} onClick={onOpen}><Icon name="bell" size={22} /></button>
      {fresh.length > 0 && <span className="ph-bell-dot" data-error={fresh.some((n) => n.kind === "err") || undefined} aria-hidden="true" />}
    </span>
  );
}

export function PhoneNotes({ onClose }: { onClose: () => void }) {
  const notes = useContext(Context);
  const list = useList(notes);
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
