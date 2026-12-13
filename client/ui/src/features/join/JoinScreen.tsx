import { useState, type FormEvent } from "react";
import type { PlayerView } from "../../ports";
import { Icon } from "../../components/Icon";
import { checkName, nameMessage } from "../profile/rules";
import { MicPicker, type Mic } from "../player";
import { formatCode } from "./code";

interface Props {
  code: string;
  name: string;
  /** The last try, to say why it failed. */
  view: PlayerView;
  mic: Mic;
  onJoin: (code: string, name: string) => void;
}

/** Join a party, in the app layout: lobby code, name, microphone. */
export function JoinScreen({ code: initialCode, name: initialName, view, mic, onJoin }: Props) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(initialName);
  const [tried, setTried] = useState<{ code: string; name: string } | null>(null);
  const formatted = formatCode(code);
  const nameErr = checkName(name);
  const joining = view.status === "connecting";
  const ok = !!formatted && !nameErr && mic.state === "allowed" && !joining;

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
    : failed === "outdated" ? "Update DubParty to join this party."
    : "";

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok || !formatted) return;
    setTried({ code, name });
    onJoin(formatted, name.trim());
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
      <div className="set-page">
        <section aria-labelledby="j-party" className="set-group">
          <h2 id="j-party" className="set-h">Party</h2>
          <div>
            <label className="ilb" htmlFor="code">Lobby code</label>
            <span style={{ display: "flex", gap: 6 }}>
              <input id="code" className="fld mono" placeholder="KXR-428" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                enterKeyHint="next" required value={code} onChange={(e) => setCode(e.target.value)}
                onBlur={() => formatted && setCode(formatted)}
                aria-invalid={!!codeMsg || undefined} aria-describedby={codeMsg ? "code-msg" : undefined}
                style={{ letterSpacing: "0.08em" }} />
              <button type="button" className="btn" onClick={paste}><Icon name="paste" size={14} />Paste</button>
            </span>
            {codeMsg && <span id="code-msg" role="alert" className="err">{codeMsg}</span>}
          </div>
        </section>
        <section aria-labelledby="j-you" className="set-group">
          <h2 id="j-you" className="set-h">You</h2>
          <div>
            <label className="ilb" htmlFor="name">Name</label>
            <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24}
              value={name} onChange={(e) => setName(e.target.value)}
              aria-invalid={!!nameMsg || undefined} aria-describedby={nameMsg ? "name-msg" : undefined} />
            {nameMsg && <span id="name-msg" role="alert" className="err">{nameMsg}</span>}
          </div>
        </section>
        <section aria-labelledby="j-mic" className="set-group" style={{ borderBottom: 0 }}>
          <h2 id="j-mic" className="set-h">Audio</h2>
          <MicField mic={mic} />
        </section>
      </div>
      <footer className="footer">
        <div role="status" className="footer-status">{status}</div>
        <button type="submit" className="btn pri" disabled={!ok}>Join party</button>
      </footer>
    </form>
  );
}

/** Microphone label, Allowed, picker and meter (Join a party and Settings). */
export function MicField({ mic }: { mic: Mic }) {
  return (
    <div>
      <span className="ilb" style={{ display: "flex", justifyContent: "space-between" }}>
        <label htmlFor="mic">Microphone</label>
        {mic.state === "allowed" && <span style={{ color: "var(--ok)" }}>Allowed</span>}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><MicPicker mic={mic} id="mic" test /></div>
    </div>
  );
}
