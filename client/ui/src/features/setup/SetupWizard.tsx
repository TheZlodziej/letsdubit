import { useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, Theme, VideosPort, WindowPort } from "../../ports";
import { TitleBar } from "../../components/TitleBar";
import { Field } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { Icon } from "../../components/Icon";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import { checkName, nameMessage } from "../profile/rules";
import { StorageFields, ThemeField, useFolderChange, type LaterChanges } from "../settings/fields";
import { MicField } from "../player/MicPanel";
import { SpeechModel } from "../speech/SpeechModel";
import { useAudioShown, type Mic } from "../player";

type Step = { title: string; body: ReactNode };

/**
 * H0 Setup (DUB-21): one Settings group a page, in Settings order, so nothing in
 * Settings is left out. First launch has no Cancel; Run setup again does.
 */
export function SetupWizard({ profile, save, onDone, onCancel, onTheme, mic, onMic, projects, videos, picker, clipboard, speech, window }: {
  /** The current profile when run again; null on first launch. */
  profile: Profile | null;
  save: (d: ProfileDraft) => Promise<void>;
  onDone: () => void;
  onCancel?: () => void;
  /** Shows a theme while it is picked. */
  onTheme: (t: Theme) => void;
  mic?: Mic;
  /** Whether Audio is shown: the microphone is on only then (DUB-105). */
  onMic?: (shown: boolean) => void;
  projects?: ProjectsPort; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; speech?: SpeechPort; window?: WindowPort;
}) {
  const [at, setAt] = useState(0);
  const [name, setName] = useState(profile?.name ?? "");
  const [touched, setTouched] = useState(false);
  const [theme, setTheme] = useState<Theme>(profile?.theme ?? "system");
  const [status, setStatus, statusBad] = useNote();
  const [modelErr, setModelErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [folders, setFolders] = useState<LaterChanges>(() => new Map());
  const nameErr = checkName(name);

  const pick = (t: Theme) => { setTheme(t); onTheme(t); };
  const note = (text: string, problem?: boolean) => setStatus(text, problem ? PROBLEM_MS : undefined);
  const { run, dialog } = useFolderChange(note);

  // Same groups, same order and same conditions as Settings (a test checks).
  const steps: Step[] = [
    {
      title: "Profile",
      body: (
        <div>
          <label className="ilb" htmlFor="nm">Name</label>
          <Field id="nm" name="nickname" autoComplete="nickname" maxLength={24} value={name} autoFocus
            aria-invalid={(touched && !!nameErr) || undefined}
            onChange={(e) => { setName(e.target.value); setTouched(true); }} onClear={() => { setName(""); setTouched(true); }} />
        </div>
      ),
    },
    ...(mic ? [{ title: "Audio", body: <MicField mic={mic} /> }] : []),
    { title: "Appearance", body: <ThemeField theme={theme} onTheme={pick} colours={profile?.colours} /> },
    ...(projects ? [{ title: "Storage", body: <StorageFields projects={projects} videos={videos} picker={picker} clipboard={clipboard} note={note} later={{ changes: folders, onChanges: setFolders }} /> }] : []),
    ...(speech ? [{ title: "Models", body: <SpeechModel speech={speech} list explain onError={setModelErr} /> }] : []),
  ];
  const last = at === steps.length - 1;
  const step = steps[at];
  useAudioShown([step], onMic);

  async function finish() {
    if (nameErr || saving) return;
    setSaving(true);
    try {
      // One that can't change stays picked, to try again or pick another.
      for (const [words, { store, change }] of folders) {
        if (await run(store, words, change) === null) return setSaving(false);
        setFolders((f) => new Map([...f].filter(([w]) => w !== words)));
      }
      await save({ name: name.trim(), relayUrl: profile?.relayUrl ?? "", webUrl: profile?.webUrl ?? "", theme, colours: profile?.colours ?? { light: {}, dark: {} } });
      onDone();
    } catch (err) {
      note(`Couldn't save: ${String(err)}`, true);
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (nameErr) return;
    if (last) void finish();
    else setAt(at + 1);
  }

  return (
    <div className="app" data-system-buttons={!!window?.system || undefined}>
      <div className="column">
        <TitleBar title="Setup" window={window} brand />
        <div className="setup">
          <Glow />
          <form className="card setup-card" aria-labelledby="h0-h" onSubmit={submit}>
            <div className="setup-body">
              <div className="row">
                <h1 id="h0-h" className="h1 grow">Set up Let’s dub it!</h1>
                {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
              </div>
              <ol className="setup-steps" aria-label="Setup steps">
                {steps.map((s, i) => (
                  <li key={s.title} aria-current={i === at ? "step" : undefined} data-done={i < at || undefined}>
                    <span className="setup-n" aria-hidden="true">{i < at ? <Icon name="check" size={14} /> : i + 1}</span><span>{s.title}</span>
                  </li>
                ))}
              </ol>
              <h2 className="h2">{step.title}</h2>
              <div className="setup-step">{step.body}</div>
            </div>
            <StatusBar lead={at > 0 && <button type="button" className="btn" onClick={() => setAt(at - 1)}>Back</button>}
              messages={[...errors(touched && nameErr ? nameMessage[nameErr] : "", statusBad ? status : "", modelErr), !statusBad && message("ok", status)]}>
              {(at > 0 || profile) && !last && <button type="button" className="tb" onClick={() => setAt(at + 1)}>Skip</button>}
              {last
                ? <button type="submit" className="btn pri" disabled={!!nameErr || saving}>Finish</button>
                : <button type="submit" className="btn pri" disabled={!!nameErr}>Next</button>}
            </StatusBar>
          </form>
          {dialog}
        </div>
      </div>
    </div>
  );
}
