import { Icon } from "../../components/Icon";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, Theme } from "../../ports";
import { SpeechModel } from "../speech/SpeechModel";
import { checkName, checkRelay, checkWeb, nameMessage, relayMessage, webMessage } from "../profile/rules";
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

/** H1 Settings: edit, then Save. Leaving with unsaved changes asks first (see App). */
export function SettingsView({ onBack, backTo = "Projects", profile, save, newId, mic, onDirty, projects, picker, speech }: {
  /** Back to where Settings was opened from. */
  onBack?: () => void; backTo?: string;
  profile: Profile; save: (d: ProfileDraft) => Promise<void>; newId: () => Promise<void>; mic?: Mic;
  onDirty: (dirty: boolean) => void; projects?: ProjectsPort; picker?: PickerPort; speech?: SpeechPort;
}) {
  const [folder, setFolder] = useState("");
  useEffect(() => { projects?.folder().then(setFolder); }, [projects]);
  const [name, setName] = useState(profile.name);
  const [relay, setRelay] = useState(profile.relayUrl);
  // Older profiles (and older desktop builds) have no link base.
  const [web, setWeb] = useState(profile.webUrl ?? "");
  // What was last saved: leaving right after Save never asks.
  const [kept, setKept] = useState(() => ({ name: profile.name, relayUrl: profile.relayUrl, webUrl: profile.webUrl ?? "", theme: profile.theme }));
  const [theme, setTheme] = useState(profile.theme);
  const [status, setStatus] = useNote();
  const [saving, setSaving] = useState(false);
  const nameErr = checkName(name);
  const relayErr = checkRelay(relay);
  const webErr = checkWeb(web);
  const dirty = name.trim() !== kept.name || relay.trim() !== kept.relayUrl || web.trim() !== kept.webUrl || theme !== kept.theme;

  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (dirty) setStatus(""); }, [dirty]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!dirty || nameErr || relayErr || webErr) return;
    setSaving(true);
    onDirty(false); // Save was pressed: leaving now, mid-save, should not ask
    try {
      const draft = { name: name.trim(), relayUrl: relay.trim(), webUrl: web.trim().replace(/\/+$/, ""), theme };
      await save(draft);
      setKept(draft);
      setName(name.trim());
      setRelay(relay.trim());
      setWeb(draft.webUrl);
      setStatus("Saved");
    } catch (err) {
      setStatus(`Couldn't save: ${String(err)}`, PROBLEM_MS);
      onDirty(true);
    } finally {
      setSaving(false);
    }
  }

  async function changeFolder() {
    try {
      const picked = await picker?.folder();
      if (!picked || !projects) return;
      setFolder(await projects.setFolder(picked));
      setStatus("Projects folder changed");
    } catch (err) {
      setStatus(`Couldn't change the projects folder: ${String(err)}`, PROBLEM_MS);
    }
  }

  async function regenerate() {
    try {
      await newId();
      setStatus("New computer ID made");
    } catch (err) {
      setStatus(`Couldn't make a new computer ID: ${String(err)}`, PROBLEM_MS);
    }
  }

  return (
    <form className="form-page" aria-labelledby="settings-h" onSubmit={submit}>
      <h1 id="settings-h" className="phd">Settings</h1>
      <div className="set-page">
        <Group id="g-profile" title="Profile">
          <div>
            <label className="ilb" htmlFor="s-name">Name</label>
            <input id="s-name" className="fld" autoComplete="nickname" maxLength={24} value={name}
              aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} />
            {nameErr && <span className="err">{nameMessage[nameErr]}</span>}
          </div>
          <div>
            <span className="ilb">Computer ID</span>
            <span className="set-value">
              <span className="mono">{profile.installId}</span>
              <button type="button" className="btn" onClick={() => void regenerate()}>Regenerate</button>
            </span>
          </div>
        </Group>
        <Group id="g-conn" title="Connection">
          <div>
            <label className="ilb" htmlFor="s-relay">Relay server</label>
            <input id="s-relay" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={relay}
              aria-invalid={!!relayErr || undefined} onChange={(e) => setRelay(e.target.value)} />
            {relayErr && <span className="err">{relayMessage[relayErr]}</span>}
          </div>
          <div>
            <label className="ilb" htmlFor="s-web">Browser link base</label>
            <input id="s-web" className="fld mono" type="url" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={web}
              placeholder="https://dub.example.net" aria-invalid={!!webErr || undefined} onChange={(e) => setWeb(e.target.value)} />
            {webErr && <span className="err">{webMessage[webErr]}</span>}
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
                <button key={id} type="button" role="radio" aria-checked={id === theme} onClick={() => setTheme(id)}>{label}</button>
              ))}
            </span>
          </div>
        </Group>
        {projects && (
          <Group id="g-storage" title="Storage">
            <div>
              <span className="ilb">Projects folder</span>
              <span className="set-value">
                <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={folder}>{folder}</span>
                {picker && <button type="button" className="btn" onClick={() => void changeFolder()}>Change</button>}
              </span>
            </div>
          </Group>
        )}
        {speech && (
          <Group id="g-model" title="Lines recognition">
            <SpeechModel speech={speech} list />
          </Group>
        )}
      </div>
      <footer className="footer">
        {onBack && <button type="button" className="tb" onClick={onBack}><Icon name="back" />{backTo}</button>}
        <div role="status" className="footer-status">{status}</div>
        <button type="submit" className="btn pri" disabled={!dirty || !!nameErr || !!relayErr || !!webErr || saving}>Save</button>
      </footer>
    </form>
  );
}
