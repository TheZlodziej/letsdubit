import { useEffect, useState } from "react";
import type { NameError } from "../../ports";
import { checkName, nameMessage } from "../profile/rules";

/** Name in the lobby (DUB-36): a new name goes to everyone once you leave the field or press Enter.
 * A name someone else has is refused in the Join card's words. */
export function NameField({ name, onRename, error }: { name: string; onRename?: (name: string) => void; error?: NameError | null }) {
  const [typed, setTyped] = useState(name);
  const [tried, setTried] = useState<string | null>(null);
  // The party's answer, or a rename from elsewhere, shows here.
  useEffect(() => setTyped(name), [name]);
  const bad = checkName(typed);
  const commit = () => {
    const n = typed.trim();
    if (bad || n === name || !onRename) return;
    setTried(n);
    onRename(n);
  };
  const refused = tried !== null && tried === typed.trim() ? error : null;
  const msg = typed && bad ? nameMessage[bad]
    : refused === "name_taken" ? `Error: ${tried} is taken. Pick another name.`
    : refused === "name_invalid" ? "Error: use 1 to 24 characters."
    : "";
  return (
    <div>
      <label className="ilb" htmlFor="party-name">Name</label>
      <input id="party-name" className="fld" autoComplete="nickname" maxLength={24} value={typed} disabled={!onRename}
        onChange={(e) => setTyped(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
        aria-invalid={!!msg || undefined} />
      {msg && <span role="alert" className="err">{msg}</span>}
    </div>
  );
}
