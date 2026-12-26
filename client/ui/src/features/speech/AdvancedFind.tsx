import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../components/Icon";
import { InfoTip } from "../../components/InfoTip";
import { Select } from "../../components/Select";
import { Slider } from "../../components/Slider";
import { UseDefault } from "../../components/UseDefault";
import { ValueField } from "../../components/ValueField";
import type { FindRules, SpeechPort } from "../../ports";
import { t, number } from "../../language";

/** About how many letters a spoken sentence has. */
const SENTENCE_LETTERS = 40;

interface Setting {
  key: keyof FindRules;
  icon: IconName;
  /** What its texts are called: "find.similar", "find.similar_about", "find.similar_info". */
  name: string;
  /** One line under the name, when it says the value too. */
  about?: (n: number) => string;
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

const seconds = { show: (ms: number) => t("common.seconds", { s: number(ms / 1000, 2) }), typed: [1000, 0.1] as [number, number] };
const letters = (n: number) => (n ? t("find.letters", { n }) : t("find.no_limit"));
const sentences = (n: number) => t("find.sentences", { n: Math.round(n / SENTENCE_LETTERS) });

const SETTINGS: Setting[] = [
  {
    key: "onePerson", icon: "voices", name: "similar", min: 20, max: 90, step: 1, down: true, ends: ["find.split_more", "find.join_more"], detecting: true,
    show: (n) => t("find.alike", { n }), typed: [1, 1],
  },
  { key: "personMs", icon: "time", name: "shortest", min: 0, max: 10_000, step: 500, detecting: true, ...seconds },
  { key: "pauseMs", icon: "pause", name: "pause", min: 200, max: 5_000, step: 100, ...seconds },
  { key: "lineMs", icon: "duration", name: "time", min: 5_000, max: 60_000, step: 1_000, ...seconds },
  {
    key: "lineLetters", icon: "letters", name: "length", min: 40, max: 400, step: 20, picks: [40, 80, 120, 200, 400], show: letters, typed: [1, 1],
    about: (n) => (n ? t("find.length_about", { sentences: sentences(n) }) : t("find.length_about_any")),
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
    const name = t(`find.${s.name}`);
    const [unit, step] = s.typed;
    return (
      <div key={s.key} className="adv-row" role="group" aria-label={name} data-off={off || undefined}>
        <span className="adv-icon"><Icon name={s.icon} size={20} /></span>
        <div className="adv-what">
          <span className="adv-name"><label htmlFor={`adv-${s.key}`}>{name}</label><InfoTip about={name}>{t(`find.${s.name}_info`)}</InfoTip></span>
          <span className="adv-about">{s.about?.(now) ?? t(`find.${s.name}_about`)}</span>
        </div>
        <div className="adv-slide">
          {/* A typed value between two steps shows at the nearest one. */}
          <Slider id={`adv-${s.key}`} min={s.min} max={max} step={s.step} value={flip(none ? max : s.min + Math.round((now - s.min) / s.step) * s.step)} disabled={off}
            aria-valuetext={s.picks && now ? `${text}, ${sentences(now)}` : text}
            onChange={(e) => { const n = flip(Number(e.target.value)); set(s.key, s.picks && n > s.max ? 0 : n); }} />
          {s.ends && <div className="adv-ends"><span>{t(s.ends[0])}</span><span>{t(s.ends[1])}</span></div>}
        </div>
        <ValueField label={name} text={text} value={none ? null : now / unit} min={s.min / unit} max={s.max / unit} step={step} disabled={off} onChange={(n) => set(s.key, Math.round(n * unit))}
          actions={s.picks && <Select arrow label={t("find.choose", { what: name })} value={String(now)} onChange={(v) => set(s.key, Number(v))}
            options={[...s.picks, 0].map((n) => ({ value: String(n), label: n ? `${letters(n)}, ${sentences(n)}` : letters(0) }))} />} />
        <UseDefault disabled={off || value[s.key] === undefined} onClick={() => set(s.key, defaults[s.key])} />
      </div>
    );
  };
  return (
    <div ref={box} className="adv" data-open={open || undefined}>
      <div className="adv-top">
        <button type="button" className="adv-open" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" />{t("find.advanced")}{!open && changed > 0 && <span className="adv-changed">{t("find.changed", { n: changed })}</span>}</button>
        <button type="button" className="btn sm" disabled={!changed} onClick={() => onChange({})}><Icon name="default" />{t("find.reset")}</button>
      </div>
      {open && <div className="adv-rows">{SETTINGS.map(row)}</div>}
    </div>
  );
}
