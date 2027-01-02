import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Empty } from "../../components/Empty";
import { Field, FieldButton, SearchField } from "../../components/Field";
import { Icon, type IconName } from "../../components/Icon";
import { Marked, QueryProvider, SettingRow, finds } from "../../components/SettingRow";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { HeldButton } from "../../components/HeldButton";
import { found } from "../../components/search";
import { useSaver, type Saver } from "../../components/saver";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { ClipboardPort, PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, Theme, ThemeColours, VideosPort } from "../../ports";
import { CopyValue } from "../../components/CopyValue";
import { LanguageField, StorageFields, THEMES, ThemeField } from "./fields";
import { language, languages, setLanguage, useLanguage, t, reason } from "../../language";
import { ColourFields, PARTS } from "./ColourFields";
import { MODELS, SpeechModel } from "../speech/SpeechModel";
import { checkName, nameMessage } from "../profile/rules";
import { About, SHORTCUTS } from "./About";
import { MicPicker } from "../player/MicPanel";
import { micMessage, useAudioShown, type Mic } from "../player";

interface Section {
  id: "profile" | "audio" | "appearance" | "storage" | "models" | "about";
  title: string; icon: IconName;
  /** What search finds it by, besides its title: the names in it, and other words for them. */
  finds: string[]; also: string;
  body: ReactNode;
}

/** The names on the microphone's own buttons. */
const micWords = () => [t("settings.input_level"), t("settings.test_mic"), t("settings.record"), t("common.hear_myself")];
/** Other words for these settings. */
const also = (...settings: string[]) => settings.map((s) => t(`find_words.${s}`)).join(" ");

/** The theme on screen when Theme is System. */
const DARK = "(prefers-color-scheme: dark)";
const watchSystem = (on: () => void) => {
  const m = globalThis.matchMedia?.(DARK);
  m?.addEventListener?.("change", on);
  return () => m?.removeEventListener?.("change", on);
};
const systemIsDark = () => !!globalThis.matchMedia?.(DARK).matches;

/** H1 Settings: sections on the left and a search over all of them; edit, then Save. Leaving with unsaved changes asks first (see App). */
export function SettingsView({ profile, save, newId, mic, onMic, onDirty, projects, edited, videos, picker, clipboard, speech, onSetup, onLook, onLanguage, saver, version }: {
  profile: Profile; save: (d: ProfileDraft) => Promise<void>; newId: () => Promise<void>; mic?: Mic;
  /** Whether Audio is shown: the microphone is on only then (DUB-105). */
  onMic?: (shown: boolean) => void;
  onDirty: (dirty: boolean) => void; projects?: ProjectsPort; /** The project still open in the editor. */ edited?: string; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; speech?: SpeechPort;
  /** Run setup again (DUB-21). */
  onSetup?: () => void;
  /** Shows a theme and its colours while they are picked. */
  onLook?: (theme: Theme, colours: ThemeColours) => void;
  /** Keeps the language picked; none where there is no choice. */
  onLanguage?: (code: string) => void;
  saver?: Saver;
  /** The app's version, for About. */
  version?: () => Promise<string>;
}) {
  const [name, setName] = useState(profile.name);
  // What was last saved: leaving right after Save never asks.
  const [kept, setKept] = useState(() => ({ name: profile.name, theme: profile.theme, colours: profile.colours, language: language() }));
  const [theme, setTheme] = useState(profile.theme);
  const [colours, setColours] = useState(profile.colours);
  const [open, setOpen] = useState<Section["id"]>("profile");
  const [query, setQuery] = useState("");
  const [status, setStatus, statusBad] = useNote();
  const [modelErr, setModelErr] = useState("");
  const [saving, setSaving] = useState(false);
  const nameErr = checkName(name);
  const spoken = useLanguage();
  const dirty = name.trim() !== kept.name || spoken !== kept.language || theme !== kept.theme || !same(colours, kept.colours);
  const system = useSyncExternalStore(watchSystem, systemIsDark, () => false);
  const shown = theme === "system" ? (system ? "dark" : "light") : theme;

  // The app shows what you pick right away, and what is saved once you leave.
  const look = useRef(onLook);
  look.current = onLook;
  const saved = useRef(kept);
  saved.current = kept;
  useEffect(() => look.current?.(theme, colours), [theme, colours]);
  useEffect(() => () => { look.current?.(saved.current.theme, saved.current.colours); setLanguage(saved.current.language); }, []);

  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  useEffect(() => { if (dirty) setStatus(""); }, [dirty]);

  async function store(): Promise<boolean> {
    if (nameErr) return false;
    if (!dirty) return true;
    setSaving(true);
    onDirty(false); // Save was pressed: leaving now, mid-save, should not ask
    try {
      // The relay address lives in Host a party now (DUB-22): keep what the profile has.
      const draft = { name: name.trim(), relayUrl: profile.relayUrl, webUrl: profile.webUrl, theme, colours };
      await save(draft);
      onLanguage?.(spoken);
      // At once: leaving right after the save puts back what is in here (DUB-217).
      setKept(saved.current = { name: draft.name, theme, colours, language: spoken });
      setName(draft.name);
      setStatus(t("settings.saved"));
      return true;
    } catch (err) {
      setStatus(t("settings.save_failed", { reason: reason(err) }), PROBLEM_MS);
      onDirty(true);
      return false;
    } finally {
      setSaving(false);
    }
  }

  useSaver(saver, store);

  async function regenerate() {
    try {
      await newId();
      setStatus(t("settings.new_id"));
    } catch (err) {
      setStatus(t("settings.new_id_failed", { reason: reason(err) }), PROBLEM_MS);
    }
  }

  const sayIt = (text: string, problem?: boolean) => setStatus(text, problem ? PROBLEM_MS : undefined);
  const sections: Section[] = [
    {
      id: "profile", title: t("settings.profile"), icon: "person", finds: [t("common.name"), t("settings.id")], also: also("name", "id"), body: <>
        <SettingRow name={t("common.name")} also={also("name")} htmlFor="s-name">
          <Field id="s-name" autoComplete="nickname" maxLength={24} value={name}
            aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} />
        </SettingRow>
        <SettingRow name={t("settings.id")} also={also("id")}>
          <CopyValue label={t("settings.id")} text={profile.installId} clipboard={clipboard} note={sayIt}>
            <FieldButton icon="regenerate" label={t("settings.regenerate")} onClick={() => void regenerate()} />
          </CopyValue>
        </SettingRow>
      </>,
    },
    ...(mic ? [{
      id: "audio", title: t("settings.audio"), icon: "mic", finds: [t("common.microphone"), ...micWords()], also: also("microphone"),
      body: <SettingRow name={t("common.microphone")} also={also("microphone")} htmlFor="mic" finds={micWords()}><div className="mic"><MicPicker mic={mic} id="mic" segments={60} /></div></SettingRow>,
    } satisfies Section] : []),
    {
      id: "appearance", title: t("settings.appearance"), icon: "colour",
      finds: [...(onLanguage ? [t("settings.language"), ...languages.map((l) => l.name)] : []), t("settings.theme"), ...THEMES.map(([, n]) => t(n)), t("settings.accent_colour"), t(`settings.${shown}_colours`), ...PARTS.map(([, n]) => t(n))],
      also: also(...(onLanguage ? ["language"] : []), "theme", "accent_colour", "colours"), body: <>
        {onLanguage && <SettingRow name={t("settings.language")} also={also("language")} finds={languages.map((l) => l.name)} htmlFor="s-lang"><LanguageField id="s-lang" /></SettingRow>}
        <ThemeField theme={theme} onTheme={setTheme} colours={colours} />
        <ColourFields theme={shown} colours={colours[shown]} onColours={(c) => setColours({ ...colours, [shown]: c })} />
      </>,
    },
    ...(projects ? [{
      id: "storage", title: t("settings.storage"), icon: "folder", finds: [t("settings.projects_folder"), ...(videos?.folder ? [t("settings.library_folder")] : [])], also: also("projects_folder", ...(videos?.folder ? ["library_folder"] : [])),
      body: <StorageFields projects={projects} edited={edited} videos={videos} picker={picker} clipboard={clipboard} note={sayIt} />,
    } satisfies Section] : []),
    ...(speech ? [{ id: "models", title: t("settings.models"), icon: "download", finds: MODELS.map(([n]) => n), also: also("models"), body: <SpeechModel speech={speech} onError={setModelErr} /> } satisfies Section] : []),
    { id: "about", title: t("settings.about"), icon: "about", finds: [t("settings.version"), ...SHORTCUTS.flatMap((s) => [t(`keys.${s.where}`), ...s.keys().map(([, does]) => does)])], also: also("version", ...SHORTCUTS.map((s) => s.where)), body: <About version={version} /> },
  ];
  const q = query.trim();
  const has = (text: string) => found(q, text);
  const hits = q ? sections.filter((s) => [s.title, ...s.finds].some((n) => finds(n, q, s.also))) : [];
  const current = sections.find((s) => s.id === open)!;
  useAudioShown(q ? hits : [current], onMic);

  return (
    <form className="form-page" aria-labelledby="settings-h" onSubmit={(e: FormEvent) => { e.preventDefault(); void store(); }}>
      <h1 id="settings-h" className="sr">{t("settings.title")}</h1>
      <div className="settings">
        {/* Enter in the search must not save. */}
        <div className="set-side" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
          <SearchField label={t("settings.search")} value={query} onChange={setQuery} width="100%" />
          <nav aria-label={t("settings.sections")}>
            {sections.map((s) => (
              <button key={s.id} type="button" className="sbi" aria-current={!q && s === current ? "page" : undefined} data-dim={(q && !hits.includes(s)) || undefined}
                onClick={() => { setOpen(s.id); setQuery(""); }}><Icon name={s.icon} />{s.title}</button>
            ))}
            {onSetup && <>
              <span className="set-line" />
              <button type="button" className="sbi" data-dim={!!q || undefined} onClick={onSetup}><Icon name="retry" />{t("settings.setup_again")}</button>
            </>}
          </nav>
        </div>
          <div className="set-open" tabIndex={current.id === "about" && !q ? 0 : undefined}>
            {!q ? <section key={current.id} aria-label={current.title} className="card set-card">{current.body}</section>
              : hits.length ? hits.map((s) => (
                <QueryProvider key={s.id} value={{ q, all: has(s.title) }}>
                  <section aria-label={s.title} className="card set-card">
                    <h2 className="h2 set-title"><Icon name={s.icon} size={18} /><span><Marked text={s.title} /></span></h2>
                    {s.body}
                  </section>
                </QueryProvider>
              ))
              : <div className="card"><Empty icon="search">{t("settings.none_with", { q })}</Empty></div>}
          </div>
      </div>
      <StatusBar messages={[
        ...errors(nameErr ? nameMessage[nameErr] : "", statusBad ? status : "", modelErr),
        micMessage(mic),
        dirty && message("warn", t("common.not_saved")),
        !statusBad && message("ok", status),
      ]}>
        <HeldButton type="submit" className="btn pri" disabled={!dirty || !!nameErr || saving}>{t("common.save")}</HeldButton>
      </StatusBar>
    </form>
  );
}

const same = (a: ThemeColours, b: ThemeColours) =>
  (["light", "dark"] as const).every((t) => PARTS.every(([part]) => a[t][part] === b[t][part]));
