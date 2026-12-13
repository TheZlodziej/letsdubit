import { useState, type FormEvent } from "react";
import type { ClipboardPort, PlayerView, WindowPort } from "../../ports";
import { TitleBar } from "../../components/TitleBar";
import { Icon } from "../../components/Icon";
import art from "../../components/split-art.svg?raw";
import "../../components/SplitForm.css";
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
  clipboard?: ClipboardPort & { read?: () => Promise<string> };
  window?: WindowPort;
  onHome?: () => void;
}

/** P1 Join a party: lobby code, name, microphone. */
export function JoinScreen({ code: initialCode, name: initialName, view, mic, onJoin, window, onHome }: Props) {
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
    if (!ok) return;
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
    <div className="app">
      <TitleBar title="Join a party" window={window} onHome={onHome} />
      <form className="split" aria-labelledby="join-h" onSubmit={submit}>
        <div className="split-left">
          <div className="split-fields">
            <h1 id="join-h" className="split-title">Join a party</h1>
            <div>
              <label className="ilb" htmlFor="code">Lobby code</label>
              <span style={{ display: "flex", gap: 6 }}>
                <input id="code" className="fld mono" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                  enterKeyHint="next" required value={code} onChange={(e) => setCode(e.target.value)}
                  onBlur={() => formatted && setCode(formatted)}
                  aria-invalid={!!codeMsg || undefined} aria-describedby="code-msg"
                  style={{ height: 36, letterSpacing: "0.08em", borderColor: codeMsg ? "var(--rec)" : undefined }} />
                <button type="button" className="btn" onClick={paste} style={{ height: 36 }}><Icon name="paste" size={14} />Paste</button>
              </span>
              <span id="code-msg" role="status" className="err" style={{ minHeight: 16 }}>{codeMsg}</span>
            </div>
            <div>
              <label className="ilb" htmlFor="name">Name</label>
              <input id="name" className="fld" name="nickname" autoComplete="nickname" enterKeyHint="go" required maxLength={24}
                value={name} onChange={(e) => setName(e.target.value)}
                aria-invalid={!!nameMsg || undefined} aria-describedby="name-msg"
                style={{ height: 36, borderColor: nameMsg ? "var(--rec)" : undefined }} />
              <span id="name-msg" role="status" className="err" style={{ minHeight: 16 }}>{nameMsg}</span>
            </div>
            <div>
              <span className="ilb" style={{ display: "flex", justifyContent: "space-between" }}>
                <label htmlFor="mic">Microphone</label>
                {mic.state === "allowed" && <span style={{ color: "var(--ok)" }}>Allowed</span>}
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><MicPicker mic={mic} id="mic" /></div>
            </div>
          </div>
        </div>
        <div className="split-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
        <footer className="footer split-footer">
          <div role="status" className="footer-status">{status}</div>
          <button type="submit" className="btn pri" disabled={!ok}>Join party</button>
        </footer>
      </form>
    </div>
  );
}
