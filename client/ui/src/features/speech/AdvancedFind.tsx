import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { InfoTip } from "../../components/InfoTip";
import { Slider } from "../../components/Slider";
import { UseDefault } from "../../components/UseDefault";
import type { FindRules, SpeechPort } from "../../ports";

/** About how many letters a spoken sentence has. */
const SENTENCE_LETTERS = 40;

interface Setting {
  key: keyof FindRules;
  name: string;
  info: string;
  min: number;
  max: number;
  step: number;
  show: (n: number) => string;
  /** A second line under the value. */
  about?: (n: number) => string;
  /** What the slider's two ends do. */
  ends?: [string, string];
  /** The slider goes from the highest value to the lowest. */
  down?: boolean;
  /** One step past the highest value is no limit (null). */
  open?: boolean;
  /** Only used while the number of characters is detected. */
  detecting?: boolean;
}

const seconds = (ms: number) => `${ms / 1000} s`;

const SETTINGS: Setting[] = [
  {
    key: "onePerson", name: "Similar voices", min: 20, max: 90, step: 1, down: true, ends: ["Split more", "Join more"], detecting: true, show: (n) => `${n}% alike`,
    info: "Two voices at least this alike count as one person. Split more if two people ended up as one character. Join more if one person ended up as several. Only used while Characters is on Detect automatically.",
  },
  {
    key: "personMs", name: "Shortest speaking time", min: 0, max: 10_000, step: 500, detecting: true, show: seconds,
    info: "Someone who speaks less than this in the whole video doesn't become a character: their lines go to whoever they sound most like. Lower it to find people with only a few words. Raise it if you get characters that aren't there. Only used while Characters is on Detect automatically.",
  },
  {
    key: "pauseMs", name: "Pause that starts a new line", min: 200, max: 5_000, step: 100, show: seconds,
    info: "When someone is quiet for this long, their next words start a new line. A shorter pause gives more and shorter lines. A longer one gives fewer and longer lines.",
  },
  {
    key: "lineMs", name: "Maximum line time", min: 5_000, max: 60_000, step: 1_000, show: seconds,
    info: "A line that would take longer than this ends at its last full sentence before it, and the rest starts a new line. A sentence is never cut, so one long sentence can take longer. Maximum line length counts too: whichever comes first ends the line.",
  },
  {
    key: "lineLetters", name: "Maximum line length", min: 40, max: 400, step: 20, open: true, show: (n) => `${n} letters`,
    about: (n) => { const s = Math.round(n / SENTENCE_LETTERS); return `about ${s} ${s === 1 ? "sentence" : "sentences"}`; },
    info: "A line with this many letters, spaces included, ends with the sentence it's in, and the next sentence starts a new line. So a line can be a little longer than this, and a sentence is never cut. Lower it for shorter lines. Maximum line time counts too: whichever comes first ends the line.",
  },
];

/** The settings few need, closed until asked for (DUB-142). `value` has only what differs from the defaults. */
export function AdvancedFind({ speech, counted, value, onChange }: { speech?: SpeechPort; /** The number of characters is given. */ counted: boolean; value: Partial<FindRules>; onChange: (value: Partial<FindRules>) => void }) {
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
  if (!defaults) return null;

  const set = (key: keyof FindRules, n: number | null) => {
    const { [key]: _, ...rest } = value;
    onChange(n === defaults[key] ? rest : { ...rest, [key]: n });
  };
  const changed = Object.keys(value).length;
  const row = (s: Setting) => {
    const now = value[s.key] === undefined ? defaults[s.key] : value[s.key]!;
    const max = s.open ? s.max + s.step : s.max;
    const flip = (n: number) => (s.down ? s.min + max - n : n);
    const off = !!s.detecting && counted;
    const text = now === null ? "No limit" : s.show(now);
    const about = now === null ? undefined : s.about?.(now);
    return (
      <div key={s.key} className="adv-row" role="group" aria-label={s.name} data-off={off || undefined}>
        <span className="adv-name"><label htmlFor={`adv-${s.key}`}>{s.name}</label><InfoTip about={s.name}>{s.info}</InfoTip></span>
        <span className="adv-slide">
          <Slider id={`adv-${s.key}`} min={s.min} max={max} step={s.step} value={flip(now ?? max)} disabled={off} aria-valuetext={about ? `${text}, ${about}` : text}
            onChange={(e) => { const n = flip(Number(e.target.value)); set(s.key, s.open && n > s.max ? null : n); }} />
          {s.ends && <span className="adv-ends"><span>{s.ends[0]}</span><span>{s.ends[1]}</span></span>}
        </span>
        <span className="adv-value">{text}{about && <span className="adv-about">{about}</span>}</span>
        <UseDefault disabled={off || value[s.key] === undefined} onClick={() => set(s.key, defaults[s.key])} />
      </div>
    );
  };
  return (
    <div ref={box} className="adv">
      <button type="button" className="tb adv-top" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" />Advanced{!open && changed > 0 && ` (${changed} changed)`}</button>
      {open && (
        <div className="adv-rows">
          {SETTINGS.filter((s) => s.detecting).map(row)}
          {counted && <p className="adv-note">The first two are only used while Characters is on Detect automatically.</p>}
          {SETTINGS.filter((s) => !s.detecting).map(row)}
        </div>
      )}
    </div>
  );
}
