// Every text on the screen, in the language picked (DUB-181). The words are in the .yaml files next to this one: a new
// file is a new language. How messages are worded: docs/messages.md.
import { Fragment, createElement, useSyncExternalStore, type ReactNode } from "react";

/** One text, or its forms by number ("one", "few", "many", "other": see Intl.PluralRules). */
type Text = string | Partial<Record<Intl.LDMLPluralRule, string>>;
interface File { language: string; [section: string]: string | Record<string, Text> }
type Values = Record<string, string | number>;

const FILES = import.meta.glob<File>("./*.yaml", { eager: true, import: "default" });
const LANGUAGES = new Map(Object.entries(FILES).map(([path, file]) => [path.replace(/^\.\/|\.yaml$/g, ""), file]));

/** The app's own language, for what another one doesn't have. */
const FIRST = "en";

/** Every language there is, by its code and its own name. */
export const languages: { code: string; name: string }[] = [...LANGUAGES].map(([code, file]) => ({ code, name: file.language }));

/** The first of these languages ("pl-PL") that the app has. */
export const knownLanguage = (wanted: readonly string[]) => wanted.map((l) => l.toLowerCase().split("-")[0]).find((l) => LANGUAGES.has(l)) ?? FIRST;

let now = FIRST;
const listeners = new Set<() => void>();
export const language = () => now;
export function setLanguage(code: string) {
  const next = LANGUAGES.has(code) ? code : FIRST;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  if (next === now) return;
  now = next;
  listeners.forEach((l) => l());
}
/** The language shown. Whoever calls this draws again when it changes, with everything under it. */
export const useLanguage = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, language);

function find(code: string, key: string): Text | undefined {
  const [section, name] = key.split(".");
  const words = LANGUAGES.get(code)?.[section];
  return typeof words === "object" ? words[name] : undefined;
}

const plurals = new Map<string, Intl.PluralRules>();
function pattern(key: string, n: Values[string] | undefined): string {
  const [code, text] = find(now, key) === undefined ? [FIRST, find(FIRST, key)] : [now, find(now, key)];
  if (typeof text !== "object") return text ?? key;
  if (!plurals.has(code)) plurals.set(code, new Intl.PluralRules(code));
  return text[plurals.get(code)!.select(Number(n ?? 1))] ?? text.other ?? key;
}

/** Ends a sentence, unless its last word already does: "Let's dub it!" and "Mr." get no second mark (DUB-182). */
const ended = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** The text `key` ("section.name") names, with each {value} in its place. `n` picks the form of one with several. */
export const t = (key: string, values: Values = {}): string =>
  pattern(key, values.n).replace(/\{(\w+)\}(\.(?=\s|$))?/g, (hole, name: string, dot?: string) =>
    !(name in values) ? hole : dot ? ended(String(values[name])) : String(values[name]));

/** The same with parts of the page in it, such as a button inside a sentence. */
export const tWith = (key: string, values: Record<string, ReactNode>): ReactNode =>
  pattern(key, values.n as number).split(/\{(\w+)\}/).map((part, i) => createElement(Fragment, { key: i }, i % 2 ? values[part] : part));

/** The text around one value, for a title that cuts a long name short: before it, it, and after it. */
export function tAround(key: string, name: string, value: string): [string, string, string] {
  const [before, after = ""] = pattern(key, undefined).split(`{${name}}`);
  return [before, value, after];
}

/** A number as this language writes it: "0.5" or "0,5". */
export const number = (n: number, digits = 1) => n.toLocaleString(now, { maximumFractionDigits: digits, useGrouping: false });

/** Between a coded text and its values, which can hold any other character. */
const SPLIT = "\u001f";

/** What a part of the app said by its code ("@disk_full", then names and values, which can be codes too), in the language
 *  shown; null when it isn't one of `section`'s. */
function coded(section: string, said: string): string | null {
  const [name, ...rest] = said.split(SPLIT);
  const key = `${section}.${name.slice(1)}`;
  if (!name.startsWith("@") || find(FIRST, key) === undefined) return null;
  const values: Values = {};
  for (let i = 0; i + 1 < rest.length; i += 2) values[rest[i]] = coded(section, rest[i + 1]) ?? rest[i + 1];
  return t(key, values);
}

/** The code something failed with, without its values; "" when it has none. */
export const saidCode = (e: unknown): string => {
  const said = (e instanceof Error ? e.message : String(e)).trim();
  return said.startsWith("@") ? said.slice(1).split(SPLIT)[0] : "";
};

/** Why something failed, to go after "because". Anything without a code is an unexpected error, with its own words so it
 *  can be reported. */
export function reason(e: unknown): string {
  const said = (e instanceof Error ? e.message : String(e)).trim();
  return coded("reasons", said) ?? (said ? t("reasons.unexpected", { details: said.replace(/[.!]$/, "") }) : t("reasons.unknown"));
}

/** The reason as a sentence of its own. */
export function reasonAlone(e: unknown): string {
  const why = reason(e);
  return ended(`${why.charAt(0).toLocaleUpperCase(now)}${why.slice(1)}`);
}

/** A line of the local server's log. */
export const logLine = (said: string): string => coded("log", said) ?? said;
