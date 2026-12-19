import { useState, type FormEvent } from "react";
import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import { MicPicker, type Mic } from "../player";
import { formatCode } from "./code";

interface Props {
  code: string;
  name: string;
  /** The last try, to say why it failed. */
  view: PlayerView;
  mic: Mic;
  /** Desktop (DUB-24): the party server's address to start with, and the online default if the build has one. */
  server?: { initial: string; online: string | null };
  /** Browser opened with ?server=… (DUB-31): the address filled in; with no code it is a local server's party. */
  local?: string;
  onJoin: (code: string, name: string, server?: string) => void;
}

/** Join a party, in the app layout: lobby code, name, microphone. */
export function JoinScreen({ code: initialCode, name: initialName, view, mic, server: where, local, onJoin }: Props) {
  const [code, setCode] = useState(initialCode);
  // Desktop: a local server's party needs only its address, an online one a code (DUB-31).
  const [kind, setKind] = useState<"local" | "online">(local !== undefined && !initialCode ? "local" : "online");
  // A browser opened on a party server (/j/local, ?server=) joins it as it is: no field to show (Jakub, 18 Dec 04:22).
  const field = !!where || local !== undefined;
  const showField = !!where;
  const needCode = !(field && kind === "local");
  const [typed, setServer] = useState<string | null>(null);
  const server = typed ?? local ?? where?.initial ?? "";
  const serverErr = field ? checkRelay(server) : null;
  const [name, setName] = useState(initialName);
  const [tried, setTried] = useState<{ code: string; name: string } | null>(null);
  const formatted = formatCode(code);
  const nameErr = checkName(name);
  const joining = view.status === "connecting";
  const ok = (!needCode || !!formatted) && !nameErr && !serverErr && mic.state === "allowed" && !joining;

  // Say why the last try failed, until the field it was about changes.
  const failed = tried && view.status === "refused" ? view.error : null;
  const nameMsg =
    failed === "name_taken" && tried?.name === name ? `${name.trim()} is already in this lobby`
    : failed === "name_invalid" && tried?.name === name ? "Use 1 to 24 characters"
    : name && nameErr ? nameMessage[nameErr] : "";
  const codeMsg =
    failed === "no_such_lobby" && tried?.code === code ? "No party with this code"
    : failed === "lobby_full" && tried?.code === code ? "This party is full (8 people)"
    : "";
  const status =
    joining ? "Joining…"
    : tried && view.status === "unreachable" ? (where ? "Can't reach the party server. Check its address." : "Can't reach the party server. Check your connection and try again.")
    : failed === "outdated" ? "Update Let's dub it! to join this party."
    : "";

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setTried({ code, name });
    onJoin(needCode ? formatted! : "", name.trim(), field ? server.trim() : undefined);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      setCode(formatCode(text) ?? text.trim());
    } catch { /* not allowed: the player can type it */ }
  }

  return (
    <form className="form-page main" aria-labelledby="join-h" onSubmit={submit}>
      <h1 id="join-h" className="phd">Join a party</h1>
      <div className="join-fields">
        {where && (
          <span role="radiogroup" aria-label="Where the party is" className="seg">
            {([["local", "Local"], ["online", "Online"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={id === kind} onClick={() => setKind(id)}>{label}</button>
            ))}
          </span>
        )}
        {showField && (
          <div>
            <label className="ilb" htmlFor="srv">Party server</label>
            <span style={{ display: "flex", gap: 6 }}>
              <input id="srv" className="fld mono" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="ws://192.168.1.134:7777"
                value={server} onChange={(e) => setServer(e.target.value)} aria-invalid={(!!server && !!serverErr) || undefined}
                aria-describedby={server && serverErr ? "srv-msg" : undefined} style={{ flex: 1, minWidth: 0 }} />
              {where?.online && kind === "online" && <button type="button" className="btn" onClick={() => setServer(where.online!)}>Use online</button>}
            </span>
            {server && serverErr && <span id="srv-msg" role="alert" className="err">{relayMessage[serverErr]}</span>}
          </div>
        )}
        {needCode && <div>
          <label className="ilb" htmlFor="code">Lobby code</label>
          <span style={{ display: "flex", gap: 6 }}>
            <input id="code" className="fld mono" placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
              enterKeyHint="next" required value={code} onChange={(e) => setCode(e.target.value)}
              onBlur={() => formatted && setCode(formatted)}
              aria-invalid={!!codeMsg || undefined} aria-describedby={codeMsg ? "code-msg" : undefined}
              style={{ letterSpacing: "0.08em", flex: 1, minWidth: 0 }} />
            <button type="button" className="btn" onClick={paste}><Icon name="paste" size={14} />Paste</button>
          </span>
          {codeMsg && <span id="code-msg" role="alert" className="err">{codeMsg}</span>}
        </div>}
        <div>
          <label className="ilb" htmlFor="name">Name</label>
          <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24}
            value={name} onChange={(e) => setName(e.target.value)}
            aria-invalid={!!nameMsg || undefined} aria-describedby={nameMsg ? "name-msg" : undefined} />
          {nameMsg && <span id="name-msg" role="alert" className="err">{nameMsg}</span>}
        </div>
        <MicField mic={mic} />
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">{status}</div>
        <button type="submit" className="btn pri" disabled={!ok}>Join party</button>
      </footer>
    </form>
  );
}

/** Microphone label, Allowed, picker and meter (Join a party and Settings). */
export function MicField({ mic, label = true }: { mic: Mic; label?: boolean }) {
  return (
    <div>
      {label && (
        <span className="ilb" style={{ display: "flex", justifyContent: "space-between" }}>
          <label htmlFor="mic">Microphone</label>
          {mic.state === "allowed" && <span style={{ color: "var(--ok)" }}>Allowed</span>}
        </span>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><MicPicker mic={mic} id="mic" test /></div>
    </div>
  );
}
