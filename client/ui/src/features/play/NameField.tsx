import { useEffect, useRef, useState } from "react";
import type { NameError } from "../../ports";
import { checkName, nameMessage, partyMessage } from "../profile/rules";
import { t } from "../../language";

/** Name in the lobby (DUB-36): a new name goes to everyone once you leave the field or the lobby, or press Enter.
 * Why a name is refused goes to the status bar, in the Join card's words (Jakub, 19 Dec 22:08). */
export function NameField({ name, onRename, error, onError, inRow = false }:
  { name: string; onRename?: (name: string) => void; error?: NameError | null; onError: (text: string) => void;
    /** Among the people on a phone (DUB-197): no label over it, and Enter closes the keyboard (DUB-221). */
    inRow?: boolean }) {
  const [typed, setTyped] = useState(name);
  const [tried, setTried] = useState<string | null>(null);
  // The party's answer, or a rename from elsewhere, shows here.
  useEffect(() => setTyped(name), [name]);
  const bad = checkName(typed);
  const commit = () => {
    const n = typed.trim();
    // Left empty, it's the name everyone still sees (DUB-216).
    if (!n) setTyped(name);
    if (bad || n === name || !onRename) return;
    setTried(n);
    onRename(n);
  };
  // The recording can start while a name is being typed: the field goes without a blur, so the name is sent then (DUB-131).
  const leave = useRef(() => {});
  leave.current = () => { if (typed.trim() !== tried) commit(); };
  useEffect(() => () => leave.current(), []);
  const refused = tried !== null && tried === typed.trim() ? error : null;
  const msg = typed && bad ? nameMessage[bad]
    : refused === "name_taken" ? partyMessage.taken(tried!)
    : refused === "name_invalid" ? partyMessage.nameLength
    : "";
  useEffect(() => onError(msg), [onError, msg]);
  return (
    <div>
      {!inRow && <label className="ilb" htmlFor="party-name">{t("join.name")}</label>}
      <input id="party-name" className="fld" autoComplete="nickname" maxLength={24} value={typed} disabled={!onRename}
        onChange={(e) => setTyped(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key !== "Enter") return; if (inRow) e.currentTarget.blur(); else commit(); }}
        enterKeyHint={inRow ? "done" : undefined} aria-invalid={!!msg || undefined} aria-label={inRow ? t("lobby.your_name") : undefined} />
    </div>
  );
}
