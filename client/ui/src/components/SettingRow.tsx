import { createContext, useContext, type ReactNode } from "react";

/** What is typed in Settings' search. `all`: the section itself matches, so every setting in it shows. */
const Query = createContext({ q: "", all: true });
export const QueryProvider = Query.Provider;

const has = (text: string, q: string) => text.toLowerCase().includes(q.toLowerCase());
/** Other words people look for a setting by, though they aren't on the screen (finding 106). */
const ALSO: Record<string, string> = {
  Name: "nickname username user player profile",
  "Computer ID": "device identifier install number",
  Microphone: "mic sound voice headset headphones volume speaker device",
  Theme: "mode night day look style design color colour appearance",
  "Accent colour": "color highlight buttons style",
  Accent: "color highlight buttons",
  "Projects folder": "directory location path disk drive space files save where",
  "Library folder": "directory location path disk drive space files save where dubbed videos exports",
  Version: "about update number release build",
  "Line editor": "shortcuts keys keyboard hotkeys",
  Record: "shortcuts keys keyboard hotkeys",
  Video: "shortcuts keys keyboard hotkeys player",
  Models: "ai speech recognition transcription subtitles language whisper voices split characters lines download remove size",
};
const COLOURS = "color colour";
/** Whether a setting with this name is one `q` looks for: by the letters on the screen, or by how another word for it starts. */
export const finds = (name: string, q: string) =>
  has(name, q) || ` ${ALSO[name] ?? (/colours?$/.test(name) ? COLOURS : "")}`.includes(` ${q.toLowerCase()}`);

/** Whether search leaves out the setting with these names. */
export function useLeftOut(...names: string[]) {
  const { q, all } = useContext(Query);
  return !all && !names.some((n) => finds(n, q));
}

/** `text` with the letters that match the search marked. */
export function Marked({ text }: { text: string }) {
  const { q } = useContext(Query);
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

/** One setting: its name and what sets it, side by side in Settings and one over the other in setup. */
export function SettingRow({ name, finds = [], htmlFor, children }: { name: string; /** Other words search finds it by. */ finds?: string[]; htmlFor?: string; children: ReactNode }) {
  const out = useLeftOut(name, ...finds);
  return (
    <div className="set-row" hidden={out}>
      {htmlFor ? <label className="set-name" htmlFor={htmlFor}><Marked text={name} /></label> : <span className="set-name"><Marked text={name} /></span>}
      <div className="set-control">{children}</div>
    </div>
  );
}
