import { Fragment, type ReactNode } from "react";
import { shortPath } from "./shortPath";

/** Status-bar notices, split by pipes (Jakub, 17 Dec 22:50). Empty ones are left out. */
export function Notices({ items }: { items: (ReactNode | false | null | undefined)[] }) {
  const shown = items.filter(Boolean);
  return <>{shown.map((n, i) => <Fragment key={i}>{i > 0 && <span className="footer-sep" aria-hidden="true">|</span>}{n}</Fragment>)}</>;
}

/** Errors as notices: red, without "Error:", each said once (Jakub, 19 Dec 22:08). */
export const errorItems = (...errors: string[]): ReactNode[] =>
  [...new Set(errors.filter(Boolean))].map((e) => <span className="footer-error">{e}</span>);

/** "Saved to <path>": the path opens its folder (Jakub, 17 Dec 22:50: no Show in folder button). */
export function SavedTo({ saved, show }: { saved: string; show?: (path: string) => void }) {
  return (
    <span className="notice"><span className="dot" style={{ background: "var(--ok)" }} />Saved to{" "}
      {show
        ? <button type="button" className="path-link" onClick={() => show(saved)} title={saved}>{shortPath(saved)}</button>
        : <span title={saved}>{shortPath(saved)}</span>}
    </span>
  );
}
