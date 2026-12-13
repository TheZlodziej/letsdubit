import { useState, type ReactNode } from "react";
import type { Profile, ProfileDraft, Theme } from "../../ports";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import { MicField } from "../join/JoinScreen";
import type { Mic } from "../player";

const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** A titled group of settings: title and what it is for, then its rows in a table. */
function Group({ id, title, desc, children }: { id: string; title: string; desc: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="set-group">
      <h2 id={id} className="set-h">{title}</h2>
      <p className="set-desc">{desc}</p>
      <div className="set-table">{children}</div>
    </section>
  );
}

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
        <Group id="g-profile" title="Profile" desc="How you show up in a party, and this computer's ID.">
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
        </Group>
        <Group id="g-conn" title="Connection" desc="The relay server your parties run through.">
          <Row label="Relay server" htmlFor="s-relay">
            <input id="s-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} onBlur={saveFields} />
            {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
          </Row>
        </Group>
        {mic && (
          <Group id="g-mic" title="Audio" desc="The microphone you record your lines with.">
            <Row label="Microphone" htmlFor="mic"><MicField mic={mic} label={false} /></Row>
          </Group>
        )}
        <Group id="g-look" title="Appearance" desc="How DubParty looks on this computer.">
          <Row label="Theme">
            <span role="radiogroup" aria-label="Theme" className="seg">
              {THEMES.map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={id === profile.theme}
                  onClick={() => void save(draft(id))}>{label}</button>
              ))}
            </span>
          </Row>
        </Group>
      </div>
    </>
  );
}
