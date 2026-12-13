import { useState, type ReactNode } from "react";
import type { Profile, ProfileDraft, Theme } from "../../ports";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import { MicField } from "../join/JoinScreen";
import type { Mic } from "../player";

const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** One setting: its label on the left, the control on the right. */
function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      {htmlFor ? <label className="set-label" htmlFor={htmlFor}>{label}</label> : <span className="set-label">{label}</span>}
      <div>{children}</div>
    </div>
  );
}

/** H1 Settings: saves a field when it is valid and you leave it; the theme saves on click. */
export function SettingsView({ profile, save, newId, mic }:
  { profile: Profile; save: (d: ProfileDraft) => Promise<void>; newId: () => Promise<void>; mic?: Mic }) {
  const [name, setName] = useState(profile.name);
  const [relay, setRelay] = useState(profile.relayUrl);
  const nameErr = checkName(name);
  const relayErr = checkRelay(relay);

  const draft = (theme: Theme): ProfileDraft => ({
    name: nameErr ? profile.name : name.trim(),
    relayUrl: relayErr ? profile.relayUrl : relay.trim(),
    theme,
  });
  const saveFields = () => {
    const d = draft(profile.theme);
    if (d.name !== profile.name || d.relayUrl !== profile.relayUrl) void save(d);
  };

  return (
    <>
      <h1 className="phd">Settings</h1>
      <div className="set-page">
        <section aria-labelledby="g-profile" className="set-group">
          <h2 id="g-profile" className="set-h">Profile</h2>
          <Row label="Name" htmlFor="s-name">
            <input id="s-name" className="fld" autoComplete="nickname" maxLength={24} value={name}
              aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} onBlur={saveFields} />
            {nameErr && <span className="err">{nameMessage[nameErr]}</span>}
          </Row>
          <Row label="Computer ID">
            <span className="set-value">
              <span className="mono">{profile.installId}</span>
              <button type="button" className="btn" onClick={() => void newId()}>Regenerate</button>
            </span>
          </Row>
        </section>
        <section aria-labelledby="g-conn" className="set-group">
          <h2 id="g-conn" className="set-h">Connection</h2>
          <Row label="Relay server" htmlFor="s-relay">
            <input id="s-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} onBlur={saveFields} />
            {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
          </Row>
        </section>
        {mic && (
          <section aria-labelledby="g-mic" className="set-group">
            <h2 id="g-mic" className="set-h">Audio</h2>
            <Row label="Microphone" htmlFor="mic"><MicField mic={mic} label={false} /></Row>
          </section>
        )}
        <section aria-labelledby="g-look" className="set-group" style={{ borderBottom: 0 }}>
          <h2 id="g-look" className="set-h">Appearance</h2>
          <Row label="Theme">
            <span role="radiogroup" aria-label="Theme" className="seg">
              {THEMES.map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={id === profile.theme}
                  onClick={() => void save(draft(id))}>{label}</button>
              ))}
            </span>
          </Row>
        </section>
      </div>
    </>
  );
}
