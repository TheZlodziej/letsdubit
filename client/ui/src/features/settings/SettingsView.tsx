import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Empty } from "../../components/Empty";
import { Field, FieldButton, SearchField } from "../../components/Field";
import { Icon, type IconName } from "../../components/Icon";
import { Marked, QueryProvider, SettingRow, finds } from "../../components/SettingRow";
import { StatusBar, errors, message } from "../../components/StatusBar";
import { useSaver, type Saver } from "../../components/saver";
import { PROBLEM_MS, useNote } from "../../components/useNote";
import type { ClipboardPort, PickerPort, Profile, ProfileDraft, ProjectsPort, SpeechPort, Theme, ThemeColours, VideosPort } from "../../ports";
import { CopyValue } from "../../components/CopyValue";
import { StorageFields, THEMES, ThemeField } from "./fields";
import { ColourFields, PARTS } from "./ColourFields";
import { MODELS, SpeechModel } from "../speech/SpeechModel";
import { checkName, nameMessage } from "../profile/rules";
import { About, SHORTCUTS } from "./About";
import { MicPicker } from "../player/MicPanel";
import { useAudioShown, type Mic } from "../player";

interface Section { title: string; icon: IconName; /** What search finds it by, besides its title. */ finds: string[]; body: ReactNode }

const MIC_WORDS = ["Input level", "Test mic", "Record", "Hear myself"];

/** The theme on screen when Theme is System. */
const DARK = "(prefers-color-scheme: dark)";
const watchSystem = (on: () => void) => {
  const m = globalThis.matchMedia?.(DARK);
  m?.addEventListener?.("change", on);
  return () => m?.removeEventListener?.("change", on);
};
const systemIsDark = () => !!globalThis.matchMedia?.(DARK).matches;

/** H1 Settings: sections on the left and a search over all of them; edit, then Save. Leaving with unsaved changes asks first (see App). */
export function SettingsView({ profile, save, newId, mic, onMic, onDirty, projects, videos, picker, clipboard, speech, onSetup, onLook, saver, version }: {
  profile: Profile; save: (d: ProfileDraft) => Promise<void>; newId: () => Promise<void>; mic?: Mic;
  /** Whether Audio is shown: the microphone is on only then (DUB-105). */
  onMic?: (shown: boolean) => void;
  onDirty: (dirty: boolean) => void; projects?: ProjectsPort; videos?: VideosPort; picker?: PickerPort; clipboard?: ClipboardPort; speech?: SpeechPort;
  /** Run setup again (DUB-21). */
  onSetup?: () => void;
  /** Shows a theme and its colours while they are picked. */
  onLook?: (theme: Theme, colours: ThemeColours) => void;
  saver?: Saver;
  /** The app's version, for About. */
  version?: () => Promise<string>;
}) {
  const [name, setName] = useState(profile.name);
  // What was last saved: leaving right after Save never asks.
  const [kept, setKept] = useState(() => ({ name: profile.name, theme: profile.theme, colours: profile.colours }));
  const [theme, setTheme] = useState(profile.theme);
  const [colours, setColours] = useState(profile.colours);
  const [open, setOpen] = useState("Profile");
  const [query, setQuery] = useState("");
  const [status, setStatus, statusBad] = useNote();
  const [modelErr, setModelErr] = useState("");
  const [saving, setSaving] = useState(false);
  const nameErr = checkName(name);
  const dirty = name.trim() !== kept.name || theme !== kept.theme || !same(colours, kept.colours);
  const system = useSyncExternalStore(watchSystem, systemIsDark, () => false);
  const shown = theme === "system" ? (system ? "dark" : "light") : theme;

  // The app shows what you pick right away, and what is saved once you leave.
  const look = useRef(onLook);
  look.current = onLook;
  const saved = useRef(kept);
  saved.current = kept;
  useEffect(() => look.current?.(theme, colours), [theme, colours]);
  useEffect(() => () => look.current?.(saved.current.theme, saved.current.colours), []);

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
      setKept({ name: draft.name, theme, colours });
      setName(draft.name);
      setStatus("Saved");
      return true;
    } catch (err) {
      setStatus(`Couldn't save: ${String(err)}`, PROBLEM_MS);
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
      setStatus("New computer ID made");
    } catch (err) {
      setStatus(`Couldn't make a new computer ID: ${String(err)}`, PROBLEM_MS);
    }
  }

  const sayIt = (t: string, problem?: boolean) => setStatus(t, problem ? PROBLEM_MS : undefined);
  const sections: Section[] = [
    {
      title: "Profile", icon: "person", finds: ["Name", "Computer ID"], body: <>
        <SettingRow name="Name" htmlFor="s-name">
          <Field id="s-name" autoComplete="nickname" maxLength={24} value={name}
            aria-invalid={!!nameErr || undefined} onChange={(e) => setName(e.target.value)} />
        </SettingRow>
        <SettingRow name="Computer ID">
          <CopyValue label="Computer ID" text={profile.installId} clipboard={clipboard} note={sayIt}>
            <FieldButton icon="regenerate" label="Regenerate" onClick={() => void regenerate()} />
          </CopyValue>
        </SettingRow>
      </>,
    },
    ...(mic ? [{
      title: "Audio", icon: "mic", finds: ["Microphone", ...MIC_WORDS],
      body: <SettingRow name="Microphone" htmlFor="mic" finds={MIC_WORDS}><div className="mic"><MicPicker mic={mic} id="mic" segments={60} /></div></SettingRow>,
    } satisfies Section] : []),
    {
      title: "Appearance", icon: "colour", finds: ["Theme", ...THEMES.map(([, n]) => n), "Accent colour", `${shown} theme colours`, ...PARTS.map(([, n]) => n)], body: <>
        <ThemeField theme={theme} onTheme={setTheme} colours={colours} />
        <ColourFields theme={shown} colours={colours[shown]} onColours={(c) => setColours({ ...colours, [shown]: c })} />
      </>,
    },
    ...(projects ? [{
      title: "Storage", icon: "folder", finds: videos?.folder ? ["Projects folder", "Library folder"] : ["Projects folder"],
      body: <StorageFields projects={projects} videos={videos} picker={picker} clipboard={clipboard} note={sayIt} />,
    } satisfies Section] : []),
    ...(speech ? [{ title: "Models", icon: "download", finds: MODELS.map(([n]) => n), body: <SpeechModel speech={speech} list onError={setModelErr} /> } satisfies Section] : []),
    { title: "About", icon: "about", finds: ["Version", ...SHORTCUTS.flatMap((s) => [s.where, ...s.keys().map(([, does]) => does)])], body: <About version={version} /> },
  ];
  const q = query.trim();
  const has = (text: string) => text.toLowerCase().includes(q.toLowerCase());
  const hits = q ? sections.filter((s) => [s.title, ...s.finds].some((n) => finds(n, q))) : [];
  const current = sections.find((s) => s.title === open)!;
  useAudioShown(q ? hits : [current], onMic);

  return (
    <form className="form-page" aria-labelledby="settings-h" onSubmit={(e: FormEvent) => { e.preventDefault(); void store(); }}>
      <h1 id="settings-h" className="sr">Settings</h1>
      <div className="settings">
        {/* Enter in the search must not save. */}
        <div className="set-side" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
          <SearchField label="Search settings" value={query} onChange={setQuery} width="100%" />
          <nav aria-label="Settings sections">
            {sections.map((s) => (
              <button key={s.title} type="button" className="sbi" aria-current={!q && s === current ? "page" : undefined} data-dim={(q && !hits.includes(s)) || undefined}
                onClick={() => { setOpen(s.title); setQuery(""); }}><Icon name={s.icon} />{s.title}</button>
            ))}
            {onSetup && <>
              <span className="set-line" />
              <button type="button" className="sbi" data-dim={!!q || undefined} onClick={onSetup}><Icon name="retry" />Run setup again</button>
            </>}
          </nav>
        </div>
          <div className="set-open">
            {!q ? <section key={current.title} aria-label={current.title} className="card set-card">{current.body}</section>
              : hits.length ? hits.map((s) => (
                <QueryProvider key={s.title} value={{ q, all: has(s.title) }}>
                  <section aria-label={s.title} className="card set-card">
                    <h2 className="h2 set-title"><Icon name={s.icon} size={18} /><span><Marked text={s.title} /></span></h2>
                    {s.body}
                  </section>
                </QueryProvider>
              ))
              : <div className="card"><Empty icon="search">No settings with “{q}”</Empty></div>}
          </div>
      </div>
      <StatusBar messages={[
        ...errors(nameErr ? nameMessage[nameErr] : "", statusBad ? status : "", modelErr),
        dirty && message("warn", "Not saved"),
        !statusBad && message("ok", status),
      ]}>
        <button type="submit" className="btn pri" disabled={!dirty || !!nameErr || saving}>Save</button>
      </StatusBar>
    </form>
  );
}

const same = (a: ThemeColours, b: ThemeColours) =>
  (["light", "dark"] as const).every((t) => PARTS.every(([part]) => a[t][part] === b[t][part]));
