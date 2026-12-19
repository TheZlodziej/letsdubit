import { useState, type FormEvent } from "react";
import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import type { Mic } from "../player";
import { MicField } from "../player/MicPanel";
import { formatCode } from "./code";
import art from "../../components/split-art.svg?raw";
import "../../components/SplitForm.css";

interface Props {
  code: string;
  name: string;
  /** The last try, to say why it failed. */
  view: PlayerView;
  mic: Mic;
  /** Browser opened with ?server=… (DUB-31): the address filled in; with no code it is a local server's party. */
  local?: string;
  onJoin: (code: string, name: string, server?: string) => void;
}

/** The browser's Join a party: lobby code, name, microphone. The desktop app joins from Play's Join card (DUB-36). */
export function JoinScreen({ code: initialCode, name: initialName, view, mic, local, onJoin }: Props) {
  const [code, setCode] = useState(initialCode);
  // Opened on a local server's party, the page needs only its address (DUB-31).
  const field = local !== undefined;
  const needCode = !(field && !initialCode);
  const [typed, setServer] = useState<string | null>(null);
  const server = typed ?? local ?? "";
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
    : tried && view.status === "unreachable" ? "Can't reach the party server. Check your connection and try again."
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

  // The setup wizard's look, form and picture (DUB-35).
  const fields = (
      <div className="split-fields">
        <h1 id="join-h" className="split-title">Join a party</h1>
        {field && (
          <div>
            <label className="ilb" htmlFor="srv">Party server</label>
            <span style={{ display: "flex", gap: 6 }}>
              <input id="srv" className="fld mono" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="ws://192.168.1.134:7777"
                value={server} onChange={(e) => setServer(e.target.value)} aria-invalid={(!!server && !!serverErr) || undefined}
                aria-describedby={server && serverErr ? "srv-msg" : undefined} style={{ flex: 1, minWidth: 0 }} />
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
  );
  const footer = (
    <footer className="footer split-footer">
      <div role="status" className="footer-status">{status}</div>
      <button type="submit" className="btn pri" disabled={!ok}>Join party</button>
    </footer>
  );
  return (
    <form className="split" aria-labelledby="join-h" onSubmit={submit}>
      <div className="split-left">{fields}</div>
      <div className="split-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
      {footer}
    </form>
  );
}
