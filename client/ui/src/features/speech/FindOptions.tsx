import { useEffect, useState } from "react";
import { Field } from "../../components/Field";
import { Select } from "../../components/Select";
import { UseDefault } from "../../components/UseDefault";
import { AdvancedFind } from "./AdvancedFind";
import type { FindHints, Language, SpeechPort } from "../../ports";

/** The most characters a project can have (CHARACTERS_MAX in client/core). */
const CHARACTERS_MAX = 40;

const AUTO = "Detect automatically";
export const DETECT: FindHints = { characters: null, language: null };

const count = (typed: string) => Math.min(Number(typed.replace(/\D/g, "")), CHARACTERS_MAX) || null;

/** How the lines are found: how many characters there are and the language they speak (DUB-135). */
export function FindOptions({ speech, value, onChange }: { speech?: SpeechPort; value: FindHints; onChange: (value: FindHints) => void }) {
  // Says that a number goes here: with only Detect automatically it looked like a list, not a field to type in
  // (Jakub, 25 Dec: "I still cannot input the number of characters myself").
  const [typing, setTyping] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  useEffect(() => {
    let live = true;
    speech?.languages().then((all) => { if (live) setLanguages([...all].sort((a, b) => a.name.localeCompare(b.name))); }, () => undefined);
    return () => { live = false; };
  }, [speech]);
  const characters = (n: number | null) => onChange({ ...value, characters: n });
  const language = (code: string | null) => onChange({ ...value, language: code });
  return (
    <>
    <div className="find-options">
      <div>
        <label className="ilb" htmlFor="find-chars">Characters</label>
        <Field id="find-chars" inputMode="numeric" autoComplete="off" placeholder={typing ? "Type a number" : `${AUTO}, or type a number`} value={value.characters ?? ""}
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          onChange={(e) => characters(count(e.target.value))} onClear={() => characters(null)}
          actions={<UseDefault disabled={value.characters === null} onClick={() => characters(null)} />} />
      </div>
      <div>
        <label className="ilb" htmlFor="find-lang">Spoken language</label>
        <Select id="find-lang" search="Search languages" placeholder={value.language ?? ""} value={value.language ?? ""} onChange={(v) => language(v || null)}
          options={[{ value: "", label: AUTO }, ...languages.map((l) => ({ value: l.code, label: l.name }))]}
          onClear={value.language === null ? undefined : () => language(null)}
          actions={<UseDefault disabled={value.language === null} onClick={() => language(null)} />} />
      </div>
    </div>
    <AdvancedFind speech={speech} counted={value.characters !== null} value={value.changes ?? {}} onChange={(changes) => onChange({ ...value, changes })} />
    </>
  );
}
