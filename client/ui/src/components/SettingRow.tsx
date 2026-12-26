import { createContext, useContext, type ReactNode } from "react";

/** What is typed in Settings' search. `all`: the section itself matches, so every setting in it shows. */
const Query = createContext({ q: "", all: true });
export const QueryProvider = Query.Provider;

const has = (text: string, q: string) => text.toLowerCase().includes(q.toLowerCase());
/** Whether a setting with this name is one `q` looks for: by the letters on the screen, or by how another word for it starts (`also`, finding 106). */
export const finds = (name: string, q: string, also = "") => has(name, q) || ` ${also}`.includes(` ${q.toLowerCase()}`);

/** Whether search leaves out the setting with these names, `also` being other words people look for it by, though they aren't on the screen. */
export function useLeftOut(also: string, ...names: string[]) {
  const { q, all } = useContext(Query);
  return !all && !names.some((n) => finds(n, q, also));
}

/** `text` with the letters that match the search marked. */
export function Marked({ text }: { text: string }) {
  const { q } = useContext(Query);
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

/** One setting: its name and what sets it, side by side in Settings and one over the other in setup. */
export function SettingRow({ name, also = "", finds = [], htmlFor, children }: { name: string; /** Other words people look for it by. */ also?: string; /** What else is in it. */ finds?: string[]; htmlFor?: string; children: ReactNode }) {
  const out = useLeftOut(also, name, ...finds);
  return (
    <div className="set-row" hidden={out}>
      {htmlFor ? <label className="set-name" htmlFor={htmlFor}><Marked text={name} /></label> : <span className="set-name"><Marked text={name} /></span>}
      <div className="set-control">{children}</div>
    </div>
  );
}
