import type { MouseEvent } from "react";
import { Icon, LogoMark, type IconName } from "./Icon";

/** In a party "record" is Progress and "dub" is recording your own lines (DUB-38). */
export type Place = "play" | "projects" | "videos" | "server" | "settings" | "lobby" | "record" | "dub" | "result";

interface Props {
  current: Place;
  go: (p: Place) => void;
  /** "KXR-428" while in a party. */
  party: string | null;
  /** The local server is running: its item shows (DUB-50). */
  server?: boolean;
  /** Places that are off for now, with why (shown as the tooltip). */
  off?: Partial<Record<Place, string>>;
  /** The party is recording: Record opens (DUB-12). */
  recording?: boolean;
  /** Result opens (DUB-13). While the party records it isn't there at all (DUB-156). */
  result?: boolean;
  open: boolean;
  /** Expands and collapses it; none on a Mac, whose button and logo are in the top bar (DUB-91). */
  toggle?: () => void;
}

/** Below this the page needs the room more than the sidebar's labels (matches app.css). */
const NARROW = "(max-width: 720px)";

/** A phone-sized window starts with the sidebar collapsed (DUB-18: the browser player didn't fit). */
export const startsOpen = (): boolean => typeof window === "undefined" || !window.matchMedia?.(NARROW).matches;

/** Expands and collapses the sidebar: in it, or in a Mac's top bar. */
export function SidebarButton({ open, toggle, className }: { open: boolean; toggle: () => void; className: string }) {
  const name = open ? "Collapse sidebar" : "Expand sidebar";
  return <button type="button" className={className} onClick={toggle} aria-expanded={open} aria-label={name} title={name}><Icon name="sidebar" /></button>;
}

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
      <span className="sb-icon"><Icon name={icon} size={18} />{tag && <span className="sb-icon-dot" title={tag} aria-hidden="true" />}</span>
      <span hidden={!open}>{label}</span>
    </a>
  );
}

/** App sidebar from the canvas (H1, H8): Play, the library, the current party, settings. No connection status (DUB-22). */
export function Sidebar({ current, go, party, server = false, off, recording = false, result = false, open, toggle }: Props) {
  const common = { current, go, open, off };
  const fold = toggle && <SidebarButton open={open} toggle={toggle} className="tp" />;
  return (
    <nav aria-label="App" className="sidebar" data-rail={!open || undefined}>
      {/* The logo does nothing: only Back goes back (Jakub, 17 Dec 02:02). */}
      {fold && (
        <div data-tauri-drag-region className="brand">
          <LogoMark /><span data-tauri-drag-region className="h2" hidden={!open}>Let&apos;s dub it!</span>
          {open && fold}
        </div>
      )}
      {!open && fold}
      {/* Play first, no Library heading (DUB-36, Jakub 19 Dec). */}
      <Item place="play" label="Play" icon="play-tab" {...common} />
      <Item place="projects" label="Projects" icon="projects" {...common} />
      <Item place="videos" label="Library" icon="library" {...common} />
      {party !== null && (
        <>
          {/* A local party has no code (DUB-31). */}
          {open && <div className="sbh">{party ? `Party ${party}` : "Party"}</div>}
          <Item place="lobby" label="Lobby" icon="users" {...common} />
          <Item place="record" label="Record" icon="mic" disabled={!recording} {...common} />
          {(result || !recording) && <Item place="result" label="Result" icon="result" disabled={!result} {...common} />}
        </>
      )}
      {/* The way back to a game dubbed alone, for as long as its takes are there (Jakub, 25 Dec: "there is no obvious way
          to go back to that summary screen"). */}
      {party === null && result && (
        <>
          {open && <div className="sbh">Singleplayer</div>}
          <Item place="result" label="Result" icon="result" {...common} />
        </>
      )}
      <span className="grow" />
      {/* Next to Settings (Jakub, 17 Dec 16:13). */}
      {server && <Item place="server" label="Local server" icon="server" {...common} tag="Running" />}
      <Item place="settings" label="Settings" icon="settings" {...common} />
    </nav>
  );
}
