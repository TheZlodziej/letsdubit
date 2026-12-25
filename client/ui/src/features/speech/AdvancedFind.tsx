import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../components/Icon";
import { InfoTip } from "../../components/InfoTip";
import { Select } from "../../components/Select";
import { Slider } from "../../components/Slider";
import { UseDefault } from "../../components/UseDefault";
import { ValueField } from "../../components/ValueField";
import type { FindRules, SpeechPort } from "../../ports";

/** About how many letters a spoken sentence has. */
const SENTENCE_LETTERS = 40;
const NO_LIMIT = "No limit";

interface Setting {
  key: keyof FindRules;
  icon: IconName;
  name: string;
  /** One line under the name. */
  about: (n: number) => string;
  /** What the (i) says: how it changes the outcome. */
  info: string;
  min: number;
  max: number;
  /** The slider's; a typed value can be finer. */
  step: number;
  show: (n: number) => string;
  /** How much of the value is 1 when typed (a second is 1000), and the smallest difference typed. */
  typed: [unit: number, step: number];
  /** What the slider's two ends do. */
  ends?: [string, string];
  /** The slider goes from the highest value to the lowest. */
  down?: boolean;
  /** Values to pick from a list; one step past the slider's highest value is no limit (0). */
  picks?: number[];
  /** Only used while the number of characters is detected. */
  detecting?: boolean;
}

const seconds = { show: (ms: number) => `${ms / 1000} s`, typed: [1000, 0.1] as [number, number] };
const letters = (n: number) => (n ? `${n} letters` : NO_LIMIT);
const sentences = (n: number) => { const s = Math.round(n / SENTENCE_LETTERS); return `about ${s} ${s === 1 ? "sentence" : "sentences"}`; };

const SETTINGS: Setting[] = [
  {
    key: "onePerson", icon: "voices", name: "Similar voices", min: 20, max: 90, step: 1, down: true, ends: ["Split more", "Join more"], detecting: true,
    show: (n) => `${n}% alike`, typed: [1, 1], about: () => "How alike two voices must be to count as one character.",
    info: "Two voices at least this alike count as one person. Split more if two people ended up as one character. Join more if one person ended up as several.",
  },
  {
    key: "personMs", icon: "time", name: "Shortest speaking time", min: 0, max: 10_000, step: 500, detecting: true, ...seconds,
    about: () => "Ignore anyone who speaks less than this in total.",
    info: "Someone who speaks less than this in the whole video doesn't become a character: their lines go to whoever they sound most like. Lower it to find people with only a few words. Raise it if you get characters that aren't there.",
  },
  {
    key: "pauseMs", icon: "pause", name: "Pause that starts a new line", min: 200, max: 5_000, step: 100, ...seconds,
    about: () => "A silence of at least this length starts a new line.",
    info: "When someone is quiet for this long, their next words start a new line. A shorter pause gives more and shorter lines. A longer one gives fewer and longer lines.",
  },
  {
    key: "lineMs", icon: "duration", name: "Maximum line time", min: 5_000, max: 60_000, step: 1_000, ...seconds,
    about: () => "The longest a single line can take.",
    info: "A line that would take longer than this is split into lines of about the same length, always where a sentence ends. A sentence is never cut, so one long sentence can take longer. Maximum line length counts too.",
  },
  {
    key: "lineLetters", icon: "letters", name: "Maximum line length", min: 40, max: 400, step: 20, picks: [40, 80, 120, 200, 400], show: letters, typed: [1, 1],
    about: (n) => (n ? `The most letters in a line, ${sentences(n)}.` : "The most letters in a line."),
    info: "A line with more letters than this, spaces included, is split into lines of about the same length, always where a sentence ends. A sentence is never cut, so one long sentence can have more. Lower it for shorter lines. Maximum line time counts too.",
  },
];

/** The settings few need, closed until asked for (DUB-142). `value` has only what differs from the defaults. */
export function AdvancedFind({ off: unused, speech, counted, value, onChange }: { /** Lines aren't found: it closes. */ off?: boolean; speech?: SpeechPort; /** The number of characters is given. */ counted: boolean; value: Partial<FindRules>; onChange: (value: Partial<FindRules>) => void }) {
  const [defaults, setDefaults] = useState<FindRules | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    speech?.findDefaults().then((d) => { if (live) setDefaults(d); }, () => undefined);
    return () => { live = false; };
  }, [speech]);
  // In a small window it opens below what the dialog shows.
  useEffect(() => { if (open) box.current?.scrollIntoView?.({ block: "nearest" }); }, [open]);
  // Closed again when finding lines is turned off, and it stays closed after (Jakub, 25 Dec).
  useEffect(() => { if (unused) setOpen(false); }, [unused]);
  if (!defaults) return null;

  const set = (key: keyof FindRules, n: number) => {
    const { [key]: _, ...rest } = value;
    onChange(n === defaults[key] ? rest : { ...rest, [key]: n });
  };
  const changed = Object.keys(value).length;
  const row = (s: Setting) => {
    const now = value[s.key] ?? defaults[s.key];
    const none = !!s.picks && now === 0;
    const max = s.picks ? s.max + s.step : s.max;
    const flip = (n: number) => (s.down ? s.min + max - n : n);
    const off = !!s.detecting && counted;
    const text = s.show(now);
    const [unit, step] = s.typed;
    return (
      <div key={s.key} className="adv-row" role="group" aria-label={s.name} data-off={off || undefined}>
        <span className="adv-icon"><Icon name={s.icon} size={20} /></span>
        <div className="adv-what">
          <span className="adv-name"><label htmlFor={`adv-${s.key}`}>{s.name}</label><InfoTip about={s.name}>{s.info}</InfoTip></span>
          <span className="adv-about">{s.about(now)}</span>
        </div>
        <div className="adv-slide">
          {/* A typed value between two steps shows at the nearest one. */}
          <Slider id={`adv-${s.key}`} min={s.min} max={max} step={s.step} value={flip(none ? max : s.min + Math.round((now - s.min) / s.step) * s.step)} disabled={off}
            aria-valuetext={s.picks && now ? `${text}, ${sentences(now)}` : text}
            onChange={(e) => { const n = flip(Number(e.target.value)); set(s.key, s.picks && n > s.max ? 0 : n); }} />
          {s.ends && <div className="adv-ends"><span>{s.ends[0]}</span><span>{s.ends[1]}</span></div>}
        </div>
        <ValueField label={s.name} text={text} value={none ? null : now / unit} min={s.min / unit} max={s.max / unit} step={step} disabled={off} onChange={(n) => set(s.key, Math.round(n * unit))}
          actions={s.picks && <Select arrow label={`Choose ${s.name.toLowerCase()}`} value={String(now)} onChange={(v) => set(s.key, Number(v))}
            options={[...s.picks, 0].map((n) => ({ value: String(n), label: n ? `${letters(n)}, ${sentences(n)}` : NO_LIMIT }))} />} />
        <UseDefault disabled={off || value[s.key] === undefined} onClick={() => set(s.key, defaults[s.key])} />
      </div>
    );
  };
  return (
    <div ref={box} className="adv" data-open={open || undefined}>
      <div className="adv-top">
        <button type="button" className="adv-open" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" />Advanced{!open && changed > 0 && <span className="adv-changed">{changed} changed</span>}</button>
        <button type="button" className="btn sm" disabled={!changed} onClick={() => onChange({})}><Icon name="default" />Reset all</button>
      </div>
      {open && <div className="adv-rows">{SETTINGS.map(row)}</div>}
    </div>
  );
}
