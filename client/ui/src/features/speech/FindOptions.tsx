import { useEffect, useState } from "react";
import { Field } from "../../components/Field";
import { Select } from "../../components/Select";
import { UseDefault } from "../../components/UseDefault";
import { AdvancedFind } from "./AdvancedFind";
import type { FindHints, Language, SpeechPort } from "../../ports";
import { language as shownIn, t, language } from "../../language";

/** The most characters a project can have (CHARACTERS_MAX in client/core). */
const CHARACTERS_MAX = 40;

/** What a spoken language is called in the app's language; its own name when that isn't known. */
const nameOf = ({ code, name }: Language) => {
  try { const known = new Intl.DisplayNames(shownIn(), { type: "language", fallback: "none" }).of(code); return known ? known.charAt(0).toLocaleUpperCase(shownIn()) + known.slice(1) : name; } catch { return name; }
};
export const DETECT: FindHints = { characters: null, language: null };

const count = (typed: string) => Math.min(Number(typed.replace(/\D/g, "")), CHARACTERS_MAX) || null;

/** How the lines are found: how many characters there are and the language they speak (DUB-135). */
export function FindOptions({ speech, off, value, onChange }: { /** The lines aren't found: all of it is grey. */ off?: boolean; speech?: SpeechPort; value: FindHints; onChange: (value: FindHints) => void }) {
  const [languages, setLanguages] = useState<Language[]>([]);
  useEffect(() => {
    let live = true;
    speech?.languages().then((all) => { if (live) setLanguages(all.map((l) => ({ ...l, name: nameOf(l) })).sort((a, b) => a.name.localeCompare(b.name, shownIn()))); }, () => undefined);
    return () => { live = false; };
  }, [speech]);
  const characters = (n: number | null) => onChange({ ...value, characters: n });
  const language = (code: string | null) => onChange({ ...value, language: code });
  return (
    <fieldset className="find" disabled={off}>
    <div className="find-options">
      <div>
        <label className="ilb" htmlFor="find-chars">{t("common.characters")}</label>
        <Field id="find-chars" inputMode="numeric" autoComplete="off" placeholder={t("find.detect")} value={value.characters ?? ""}
          onChange={(e) => characters(count(e.target.value))} onClear={() => characters(null)}
          actions={<UseDefault disabled={value.characters === null} onClick={() => characters(null)} />} />
      </div>
      <div>
        <label className="ilb" htmlFor="find-lang">{t("find.language")}</label>
        <Select id="find-lang" search={t("find.search_languages")} placeholder={value.language ?? ""} value={value.language ?? ""} onChange={(v) => language(v || null)}
          options={[{ value: "", label: t("find.detect") }, ...languages.map((l) => ({ value: l.code, label: l.name }))]}
          onClear={value.language === null ? undefined : () => language(null)}
          actions={<UseDefault disabled={value.language === null} onClick={() => language(null)} />} />
      </div>
    </div>
    <AdvancedFind off={off} speech={speech} counted={value.characters !== null} value={value.changes ?? {}} onChange={(changes) => onChange({ ...value, changes })} />
    </fieldset>
  );
}
