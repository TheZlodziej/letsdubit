import { useState, type MouseEvent } from "react";
import { Icon, type IconName } from "./Icon";

export type Place = "projects" | "videos" | "host" | "join" | "settings" | "lobby" | "record" | "result";

export interface Connection {
  label: string;
  /** CSS colour of the status dot. */
  dot: string;
}

interface Props {
  current: Place;
  go: (p: Place) => void;
  /** "KXR-428" while in a party. */
  party: string | null;
  connection: Connection;
  /** Library and Settings: desktop only. */
  library?: boolean;
  /** Places that are off for now, with why (shown as the tooltip). */
  off?: Partial<Record<Place, string>>;
}

/** Below this the page needs the room more than the sidebar's labels (matches app.css). */
export const NARROW = "(max-width: 720px)";

function Item({ place, label, icon, current, go, open, disabled = false, off }:
  { place: Place; label: string; icon: IconName; current: Place; go: (p: Place) => void; open: boolean; disabled?: boolean; off?: Partial<Record<Place, string>> }) {
  const why = off?.[place];
  const no = disabled || !!why;
  const click = (e: MouseEvent) => { e.preventDefault(); if (!no) go(place); };
  return (
    <a className="sbi" href={`#${place}`} aria-current={place === current ? "page" : undefined}
      aria-label={label} title={why ?? label} aria-disabled={no || undefined} onClick={click}>
      <Icon name={icon} /><span hidden={!open}>{label}</span>
    </a>
  );
}

/** App sidebar from the canvas (H1, H4): library, the current party, status, settings. */
export function Sidebar({ current, go, party, connection, library = true, off }: Props) {
  // A phone-sized window starts with the sidebar collapsed (DUB-18: the browser player didn't fit).
  const [open, setOpen] = useState(() => typeof window === "undefined" || !window.matchMedia?.(NARROW).matches);
  const common = { current, go, open, off };
  const toggle = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <nav aria-label="App" className="sidebar" style={{ width: open ? 200 : 52 }}>
      <button type="button" className="sbi" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={toggle} title={toggle}
        style={{ color: "var(--muted)" }}>
        <Icon name="sidebar" /><span hidden={!open}>Collapse</span>
      </button>
      {library && (
        <>
          <div className="sbh"><span hidden={!open}>Library</span></div>
          <Item place="projects" label="Projects" icon="projects" {...common} />
          <Item place="videos" label="Dubbed videos" icon="videos" {...common} />
          <Item place="host" label="Host a party" icon="users" {...common} />
          <Item place="join" label="Join a party" icon="join" {...common} />
        </>
      )}
      {party && (
        <>
          <div className="sbh"><span hidden={!open}>Party {party}</span></div>
          <Item place="lobby" label="Lobby" icon="lobby" {...common} />
          <Item place="record" label="Record" icon="mic" disabled {...common} />
          <Item place="result" label="Result" icon="result" disabled {...common} />
        </>
      )}
      <span style={{ flex: 1 }} />
      <div role="status" className="sbi" aria-label={connection.label} title={connection.label} style={{ cursor: "default" }}>
        <span className="sb-dot-box"><span className="sb-dot" style={{ background: connection.dot }} /></span>
        <span hidden={!open} style={{ color: "var(--text-2)" }}>{connection.label}</span>
      </div>
      {library && <Item place="settings" label="Settings" icon="settings" {...common} />}
    </nav>
  );
}
