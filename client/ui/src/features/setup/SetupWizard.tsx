import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ClipboardPort, PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, Theme, VideosPort, WindowPort } from "../../ports";
import { TitleBar } from "../../components/TitleBar";
import { Field } from "../../components/Field";
import { Glow } from "../../components/Glow";
import { Icon } from "../../components/Icon";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import { checkName, nameMessage } from "../profile/rules";
import { LanguageField, StorageFields, ThemeField, useFolderChange, type LaterChanges } from "../settings/fields";
import { language, setLanguage, t, reason } from "../../language";
import { MicField } from "../player/MicPanel";
import { ModelList } from "../speech/SpeechModel";
import { useModels } from "../speech/useModels";
import { micMessage, useAudioShown, type Mic } from "../player";

type Step = { id: string; title: string; body: ReactNode };

/**
 * H0 Setup (DUB-21): one Settings group a page, in Settings order, so nothing in
 * Settings is left out. First launch has no Cancel; Run setup again does.
 */
export function SetupWizard({ profile, save, onDone, onCancel, onTheme, onLanguage, mic, onMic, projects, edited, videos, picker, clipboard, speech, window }: {
  /** The current profile when run again; null on first launch. */
  profile: Profile | null;
  save: (d: ProfileDraft) => Promise<void>;
  onDone: () => void;
  onCancel?: () => void;
  /** Shows a theme while it is picked. */
  onTheme: (t: Theme) => void;
  /** Keeps the language picked; none where there is no choice. */
  onLanguage?: (code: string) => void;
  mic?: Mic;
  /** Whether Audio is shown: the microphone is on only then (DUB-105). */
  onMic?: (shown: boolean) => void;
  projects?: ProjectsPort; /** The project still open in the editor. */ edited?: string; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; speech?: SpeechPort; window?: WindowPort;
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
  // Here, as their Download is in the bar: at the end of their list it was out of sight in a small window (DUB-222).
  const models = useModels(speech);
  // Before setup: Cancel goes back to it. Settings, when it opened this, puts an unsaved one back first (DUB-217).
  const languageBefore = useRef(language());
  useEffect(() => { languageBefore.current = language(); }, []);

  const pick = (t: Theme) => { setTheme(t); onTheme(t); };
  const note = (text: string, problem?: boolean) => setStatus(text, problem ? PROBLEM_MS : undefined);
  const { run, dialog } = useFolderChange(note);

  // The language first, to read the rest in it. Then the same groups, order and conditions as Settings (a test checks).
  const steps: Step[] = [
    ...(onLanguage ? [{ id: "language", title: t("settings.language"), body: <div><label className="ilb" htmlFor="lang">{t("settings.language")}</label><LanguageField id="lang" /></div> }] : []),
    {
      id: "profile", title: t("settings.profile"),
      body: (
        <div>
          <label className="ilb" htmlFor="nm">{t("common.name")}</label>
          <Field id="nm" name="nickname" autoComplete="nickname" maxLength={24} value={name}
            aria-invalid={(touched && !!nameErr) || undefined}
            onChange={(e) => { setName(e.target.value); setTouched(true); }} onClear={() => { setName(""); setTouched(true); }} />
        </div>
      ),
    },
    ...(mic ? [{ id: "audio", title: t("settings.audio"), body: <MicField mic={mic} /> }] : []),
    { id: "appearance", title: t("settings.appearance"), body: <ThemeField theme={theme} onTheme={pick} colours={profile?.colours} /> },
    ...(projects ? [{ id: "storage", title: t("settings.storage"), body: <StorageFields projects={projects} edited={edited} videos={videos} picker={picker} clipboard={clipboard} note={note} later={{ changes: folders, onChanges: setFolders }} /> }] : []),
    ...(speech ? [{ id: "models", title: t("settings.models"), body: <ModelList speech={speech} models={models} explain inBar onError={setModelErr} /> }] : []),
  ];
  const last = at === steps.length - 1;
  const step = steps[at];
  const loading = last && models.run;
  /** The models can be downloaded from the bar, which is what's most worth pressing then. */
  const offers = last && !!speech && !models.run && !!models.state && !models.state.ready;
  /** The name is asked for after the language. */
  const stuck = !!nameErr && step.id !== "language";
  useAudioShown([step], onMic);
  // The keyboard goes to what is asked, not to a button (DUB-217).
  const asked = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => asked.current?.querySelector<HTMLElement>("input:not([readonly]),[role=combobox],[role=radio][aria-checked=true]")?.focus(), [step.id]);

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
      onLanguage?.(language());
      onDone();
    } catch (err) {
      note(t("settings.save_failed", { reason: reason(err) }), true);
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (stuck) return;
    if (last) void finish();
    else setAt(at + 1);
  }

  return (
    <div className="app" data-system-buttons={!!window?.system || undefined}>
      <div className="column">
        <TitleBar title={t("settings.setup")} window={window} brand />
        <div className="setup">
          <Glow />
          <form className="card setup-card" aria-labelledby="h0-h" onSubmit={submit}>
            <div className="setup-body">
              <div className="row">
                <h1 id="h0-h" className="h1 grow">{t("settings.setup_title")}</h1>
                {onCancel && <button type="button" className="btn" onClick={() => { setLanguage(languageBefore.current); onCancel(); }}>{t("common.cancel")}</button>}
              </div>
              <ol className="setup-steps" aria-label={t("settings.setup_steps")}>
                {steps.map((s, i) => (
                  <li key={s.id} aria-current={i === at ? "step" : undefined} data-done={i < at || undefined}>
                    <span className="setup-n" aria-hidden="true">{i < at ? <Icon name="check" size={14} /> : i + 1}</span><span>{s.title}</span>
                  </li>
                ))}
              </ol>
              <h2 className="h2">{step.title}</h2>
              <div ref={asked} className="setup-step">{step.body}</div>
            </div>
            <StatusBar lead={at > 0 && <button type="button" className="btn" onClick={() => setAt(at - 1)}>{t("common.back")}</button>}
              messages={[...errors(touched && nameErr ? nameMessage[nameErr] : "", statusBad ? status : "", modelErr), micMessage(mic),
                loading && message("work", `${t("models.downloading")} ${loading.percent}%`), !statusBad && message("ok", status)]}>
              {/* Nobody gets past their name without one (DUB-217). */}
              {(profile ? !stuck : at > 0 && step.id !== "profile") && !last && <button type="button" className="tb" onClick={() => setAt(at + 1)}>{t("settings.skip")}</button>}
              {offers && <button type="button" className="btn pri" onClick={() => void models.download()}><Icon name="download" />{t("models.get")}</button>}
              {loading && <button type="button" className="btn danger" aria-label={t("models.stop")} onClick={() => speech!.stop()}><Icon name="stop" />{t("common.stop")}</button>}
              {last
                ? <button type="submit" className={offers ? "btn" : "btn pri"} disabled={!!nameErr || saving}>{t("settings.finish")}</button>
                : <button type="submit" className="btn pri" disabled={stuck}>{t("settings.next")}</button>}
            </StatusBar>
          </form>
          {dialog}
        </div>
      </div>
    </div>
  );
}
