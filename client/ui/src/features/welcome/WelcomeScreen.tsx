import { useState, type FormEvent } from "react";
import type { ProfileDraft, WindowPort } from "../../ports";
import { TitleBar } from "../../components/TitleBar";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import art from "../../components/split-art.svg?raw";
import "../../components/SplitForm.css";

/** The relay most people start with: the one from deploy/server on this computer. */
export const DEFAULT_RELAY = "ws://localhost:7777";

/** H0 First launch: name and relay server. */
export function WelcomeScreen({ onDone, window }: { onDone: (d: ProfileDraft) => Promise<void>; window?: WindowPort }) {
  const [name, setName] = useState("");
  const [relay, setRelay] = useState(DEFAULT_RELAY);
  const [touched, setTouched] = useState({ name: false, relay: false });
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const nameErr = checkName(name);
  const relayErr = checkRelay(relay);
  const ok = !nameErr && !relayErr;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok || saving) return;
    setSaving(true);
    setFailure("");
    try {
      await onDone({ name, relayUrl: relay, webUrl: "", theme: "system" });
    } catch (err) {
      setFailure(String(err));
      setSaving(false);
    }
  }

  return (
    <div className="app">
      <TitleBar title="First launch" window={window} />
      <form className="split" aria-labelledby="h0-h" onSubmit={submit}>
        <div className="split-left">
          <div className="split-fields">
            <h1 id="h0-h" className="split-title">Set up Let's dub it!</h1>
            <div>
              <label className="ilb" htmlFor="nm">Name</label>
              <input id="nm" className="fld nm" name="nickname" autoComplete="nickname" maxLength={24} value={name}
                aria-invalid={(touched.name && !!nameErr) || undefined} aria-describedby={nameErr ? "nm-err" : undefined}
                onChange={(e) => { setName(e.target.value); setTouched((t) => ({ ...t, name: true })); }}
                style={{ height: 36, fontSize: 14 }} />
              {touched.name && nameErr && <span id="nm-err" className="err">{nameMessage[nameErr]}</span>}
            </div>
            <div>
              <label className="ilb" htmlFor="relay">Relay server</label>
              <input id="relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
                aria-invalid={(touched.relay && !!relayErr) || undefined} aria-describedby={relayErr ? "relay-err" : undefined}
                onChange={(e) => { setRelay(e.target.value); setTouched((t) => ({ ...t, relay: true })); }}
                style={{ height: 36 }} />
              {touched.relay && relayErr && <span id="relay-err" className="err">{relayMessage[relayErr]}</span>}
            </div>
          </div>
        </div>
        <div className="split-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
        <footer className="footer split-footer">
          <div role="status" className="footer-status">{failure}</div>
          <button type="submit" className="btn pri" disabled={!ok || saving}>Continue</button>
        </footer>
      </form>
    </div>
  );
}
