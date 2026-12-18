import { useState, type MouseEvent } from "react";
import { Icon, type IconName } from "./Icon";

/** In a party "record" is Progress and "dub" is recording your own lines (DUB-38). */
export type Place = "projects" | "videos" | "host" | "join" | "server" | "settings" | "lobby" | "record" | "dub" | "result";

interface Props {
  current: Place;
  go: (p: Place) => void;
  /** "KXR-428" while in a party. */
  party: string | null;
  /** Library and Settings: desktop only. */
  library?: boolean;
  /** Shows the Local server item (DUB-22). */
  server?: boolean;
  /** The local server is running (DUB-31). */
  serverOn?: boolean;
  /** Places that are off for now, with why (shown as the tooltip). */
  off?: Partial<Record<Place, string>>;
  /** The party is recording: Record opens (DUB-12). */
  recording?: boolean;
  /** Export opens (DUB-13). */
  result?: boolean;
}

/** Below this the page needs the room more than the sidebar's labels (matches app.css). */
export const NARROW = "(max-width: 720px)";

function Item({ place, label, icon, current, go, open, disabled = false, off, tag }:
  { place: Place; label: string; icon: IconName; current: Place; go: (p: Place) => void; open: boolean; disabled?: boolean; off?: Partial<Record<Place, string>>;
    /** A status shown as a green dot on the icon (DUB-31). */
    tag?: string }) {
  const why = off?.[place];
  const no = disabled || !!why;
  const click = (e: MouseEvent) => { e.preventDefault(); if (!no) go(place); };
  return (
    <a className="sbi" href={`#${place}`} aria-current={place === (current === "dub" ? "record" : current) ? "page" : undefined}
      aria-label={label} title={why ?? label} aria-disabled={no || undefined} onClick={click}>
      <span className="sb-icon"><Icon name={icon} />{tag && <span className="sb-icon-dot" title={tag} aria-hidden="true" />}</span>
      <span hidden={!open}>{label}</span>
    </a>
  );
}

/** App sidebar from the canvas (H1, H4): library, the current party, settings. No connection status (DUB-22). */
export function Sidebar({ current, go, party, library = true, server = false, serverOn = false, off, recording = false, result = false }: Props) {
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
      {party !== null && (
        <>
          {/* A local party has no code (DUB-31). */}
          <div className="sbh"><span hidden={!open}>{party ? `Party ${party}` : "Party"}</span></div>
          <Item place="lobby" label="Lobby" icon="lobby" {...common} />
          <Item place="record" label="Record" icon="mic" disabled={!recording} {...common} />
          <Item place="result" label="Result" icon="result" disabled={!result} {...common} />
        </>
      )}
      <span style={{ flex: 1 }} />
      {/* Next to Settings (Jakub, 17 Dec 16:13). */}
      {library && server && <Item place="server" label="Local server" icon="server" {...common} tag={serverOn ? "Running" : undefined} />}
      {library && <Item place="settings" label="Settings" icon="settings" {...common} />}
    </nav>
  );
}
