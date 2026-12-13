import { useState } from "react";
import type { Profile, ProfileDraft, Theme } from "../../ports";
import { checkName, checkRelay, checkWeb, nameMessage, relayMessage, webMessage } from "../profile/rules";
import { MicField } from "../join/JoinScreen";
import type { Mic } from "../player";

const THEMES: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];

/** H1 Settings: saves a field when it is valid and you leave it; the theme saves on click. */
export function SettingsView({ profile, save, mic }: { profile: Profile; save: (d: ProfileDraft) => Promise<void>; mic?: Mic }) {
  const [name, setName] = useState(profile.name);
  const [relay, setRelay] = useState(profile.relayUrl);
  const [web, setWeb] = useState(profile.webUrl);
  const webErr = checkWeb(web);
  const nameErr = checkName(name);
  const relayErr = checkRelay(relay);

  const draft = (theme: Theme): ProfileDraft => ({
    name: nameErr ? profile.name : name.trim(),
    relayUrl: relayErr ? profile.relayUrl : relay.trim(),
    webUrl: webErr ? profile.webUrl : web.trim(),
    theme,
  });
  const saveFields = () => {
    const d = draft(profile.theme);
    if (d.name !== profile.name || d.relayUrl !== profile.relayUrl || d.webUrl !== profile.webUrl) void save(d);
  };

  return (
    <>
      <h1 className="phd">Settings</h1>
      <div className="set-page">
        <div>
          <section aria-labelledby="g-profile" className="set-group">
            <h2 id="g-profile" className="set-h">Profile</h2>
            <div>
              <label className="ilb" htmlFor="s-name">Name</label>
              <input id="s-name" className="fld" autoComplete="nickname" maxLength={24} value={name}
                aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} onBlur={saveFields} />
              {nameErr && <span className="err">{nameMessage[nameErr]}</span>}
            </div>
            <div>
              <span className="ilb">Computer ID</span>
              <span className="fld mono" style={{ display: "flex", alignItems: "center", background: "var(--sunken)", color: "var(--text-2)" }}>{profile.installId}</span>
            </div>
          </section>
          <section aria-labelledby="g-conn" className="set-group">
            <h2 id="g-conn" className="set-h">Connection</h2>
            <div>
              <label className="ilb" htmlFor="s-relay">Relay server</label>
              <input id="s-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
                aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} onBlur={saveFields} />
              {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
            </div>
            <div>
              <label className="ilb" htmlFor="s-web">Browser join page</label>
              <input id="s-web" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web}
                placeholder="https://dub.example.net" aria-describedby="s-web-help"
                aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)} onBlur={saveFields} />
              {webErr
                ? <span className="err">{webMessage[webErr]}</span>
                : <span id="s-web-help" className="lbl" style={{ display: "block", marginTop: 6 }}>Where browser players open the party, for Copy browser link. Leave empty if the relay address ends in /relay.</span>}
            </div>
          </section>
          {mic && (
            <section aria-labelledby="g-mic" className="set-group">
              <h2 id="g-mic" className="set-h">Audio</h2>
              <MicField mic={mic} />
            </section>
          )}
          <section aria-labelledby="g-look" className="set-group" style={{ borderBottom: 0 }}>
            <h2 id="g-look" className="set-h">Appearance</h2>
            <div>
              <span className="ilb" id="s-theme">Theme</span>
              <span role="radiogroup" aria-labelledby="s-theme" className="seg">
                {THEMES.map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={id === profile.theme}
                    onClick={() => void save(draft(id))}>{label}</button>
                ))}
              </span>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
