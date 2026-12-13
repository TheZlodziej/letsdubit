import { useState, type ReactNode } from "react";
import type { Profile, ProfileDraft, Theme } from "../../ports";
import { checkName, checkRelay, nameMessage, relayMessage } from "../profile/rules";
import { MicField } from "../join/JoinScreen";
import type { Mic } from "../player";

const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** A section: its title on the left, its fields on the right. */
function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="set-group">
      <h2 id={id} className="set-h">{title}</h2>
      <div className="set-fields">{children}</div>
    </section>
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
        <Group id="g-profile" title="Profile">
          <div>
            <label className="ilb" htmlFor="s-name">Name</label>
            <input id="s-name" className="fld" autoComplete="nickname" maxLength={24} value={name}
              aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} onBlur={saveFields} />
            {nameErr && <span className="err">{nameMessage[nameErr]}</span>}
          </div>
          <div>
            <span className="ilb">Computer ID</span>
            <span className="set-value">
              <span className="mono">{profile.installId}</span>
              <button type="button" className="btn" onClick={() => void newId()}>Regenerate</button>
            </span>
          </div>
        </Group>
        <Group id="g-conn" title="Connection">
          <div>
            <label className="ilb" htmlFor="s-relay">Relay server</label>
            <input id="s-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} onBlur={saveFields} />
            {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
          </div>
        </Group>
        {mic && (
          <Group id="g-mic" title="Audio">
            <MicField mic={mic} />
          </Group>
        )}
        <Group id="g-look" title="Appearance">
          <div>
            <span className="ilb" id="s-theme">Theme</span>
            <span role="radiogroup" aria-labelledby="s-theme" className="seg">
              {THEMES.map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={id === profile.theme}
                  onClick={() => void save(draft(id))}>{label}</button>
              ))}
            </span>
          </div>
        </Group>
      </div>
    </>
  );
}
