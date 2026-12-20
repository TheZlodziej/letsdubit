import { Icon } from "../../components/Icon";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Notices, errorItems } from "../../components/Notices";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { ClipboardPort, PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, VideosPort } from "../../ports";
import { CopyValue } from "../../components/CopyValue";
import { FolderField, LibraryFolderField, ThemeField } from "./fields";
import { SpeechModel } from "../speech/SpeechModel";
import { checkName, nameMessage } from "../profile/rules";
import { MicField } from "../player/MicPanel";
import type { Mic } from "../player";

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
export function SettingsView({ onBack, backTo = "Projects", profile, save, newId, mic, onDirty, projects, videos, picker, clipboard, speech, onSetup }: {
  /** Back to where Settings was opened from. */
  onBack?: () => void; backTo?: string;
  profile: Profile; save: (d: ProfileDraft) => Promise<void>; newId: () => Promise<void>; mic?: Mic;
  onDirty: (dirty: boolean) => void; projects?: ProjectsPort; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; speech?: SpeechPort;
  /** Run setup again (DUB-21). */
  onSetup?: () => void;
}) {
  const [name, setName] = useState(profile.name);
  // What was last saved: leaving right after Save never asks.
  const [kept, setKept] = useState(() => ({ name: profile.name, theme: profile.theme }));
  const [theme, setTheme] = useState(profile.theme);
  const [status, setStatus, statusBad] = useNote();
  const [modelErr, setModelErr] = useState("");
  const [saving, setSaving] = useState(false);
  const nameErr = checkName(name);
  const dirty = name.trim() !== kept.name || theme !== kept.theme;

  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (dirty) setStatus(""); }, [dirty]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!dirty || nameErr) return;
    setSaving(true);
    onDirty(false); // Save was pressed: leaving now, mid-save, should not ask
    try {
      // The relay address lives in Host a party now (DUB-22): keep what the profile has.
      const draft = { name: name.trim(), relayUrl: profile.relayUrl, webUrl: profile.webUrl ?? "", theme };
      await save(draft);
      setKept({ name: draft.name, theme });
      setName(draft.name);
      setStatus("Saved");
    } catch (err) {
      setStatus(`Couldn't save: ${String(err)}`, PROBLEM_MS);
      onDirty(true);
    } finally {
      setSaving(false);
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
          </div>
          <div>
            <span className="ilb">Computer ID</span>
            <span className="set-value">
              <CopyValue label="Computer ID" text={profile.installId} clipboard={clipboard} note={(t, problem) => setStatus(t, problem ? PROBLEM_MS : undefined)} />
              <button type="button" className="btn icon-btn" aria-label="Regenerate" title="Regenerate" onClick={() => void regenerate()}><Icon name="refresh" size={14} /></button>
            </span>
          </div>
        </Group>
        {mic && (
          <Group id="g-mic" title="Audio">
            <MicField mic={mic} />
          </Group>
        )}
        <Group id="g-look" title="Appearance">
          <ThemeField theme={theme} onTheme={setTheme} />
        </Group>
        {projects && (
          <Group id="g-storage" title="Storage">
            <FolderField projects={projects} picker={picker} clipboard={clipboard} note={(t, problem) => setStatus(t, problem ? PROBLEM_MS : undefined)} />
            {videos?.folder && videos.setFolder && videos.moveFolder && (
              <LibraryFolderField videos={videos as Required<VideosPort>} picker={picker} clipboard={clipboard} note={(t, problem) => setStatus(t, problem ? PROBLEM_MS : undefined)} />
            )}
          </Group>
        )}
        {speech && (
          <Group id="g-model" title="Lines recognition">
            <SpeechModel speech={speech} list onError={setModelErr} />
          </Group>
        )}
        {onSetup && (
          <Group id="g-setup" title="Setup">
            <div>
              <span className="ilb">Setup wizard</span>
              <span className="set-value">
                <span>Go through the setup steps again</span>
                <button type="button" className="btn" onClick={onSetup}>Run setup again</button>
              </span>
            </div>
          </Group>
        )}
      </div>
      <footer className="footer">
        {onBack && <button type="button" className="tb" onClick={onBack}><Icon name="back" />{backTo}</button>}
        <div role="status" className="footer-status"><Notices items={[...errorItems(nameErr ? nameMessage[nameErr] : "", statusBad ? status : "", modelErr), !statusBad && status]} /></div>
        <button type="submit" className="btn pri" disabled={!dirty || !!nameErr || saving}>Save</button>
      </footer>
    </form>
  );
}
