import { useLayoutEffect, useRef } from "react";
import { Icon, LogoMark, type IconName } from "./Icon";
import { t } from "../language";

/** In a party "record" is Progress and "dub" is recording your own lines (DUB-38). */
export type Place = "play" | "projects" | "videos" | "server" | "settings" | "lobby" | "record" | "dub" | "result";

/** The party's page that matters now, the only one the sidebar has (Jakub, 26 Dec: "the player should only see relevant
 *  screens", DUB-158). Record is Progress and recording your own lines. */
export type PartyPage = "lobby" | "record" | "result";
const PARTY_PAGES: Record<PartyPage, { label: string; icon: IconName }> = {
  lobby: { label: "nav.lobby", icon: "users" }, record: { label: "nav.record", icon: "mic" }, result: { label: "nav.result", icon: "result" },
};

interface Props {
  current: Place;
  go: (p: Place) => void;
  /** "KXR-428" while in a party. */
  party: string | null;
  /** The local server is running: its item shows (DUB-50). */
  server?: boolean;
  /** Places that are off for now, with why (shown as the tooltip). */
  off?: Partial<Record<Place, string>>;
  page?: PartyPage;
  /** Outside a party: the Result is of a game dubbed alone, not of a party that ended. */
  alone?: boolean;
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
  const name = open ? t("nav.collapse") : t("nav.expand");
  return <button type="button" className={className} onClick={toggle} aria-expanded={open} aria-label={name} title={name}><Icon name="sidebar" /></button>;
}

function Item({ place, label, icon, current, go, open, off, tag }:
  { place: Place; label: string; icon: IconName; current: Place; go: (p: Place) => void; open: boolean; off?: Partial<Record<Place, string>>;
    /** A status shown as a green dot on the icon (DUB-31). */
    tag?: string }) {
  const why = off?.[place];
  const no = !!why;
  return (
    // Not a link of the page's: a middle click opened it in the same window on Linux, and Back was broken (DUB-217).
    <button type="button" role="link" className="sbi" aria-current={place === (current === "dub" ? "record" : current) ? "page" : undefined}
      aria-label={label} title={why ?? label} aria-disabled={no || undefined} onClick={() => { if (!no) go(place); }}>
      <span className="sb-icon"><Icon name={icon} size={18} />{tag && <span className="sb-icon-dot" title={tag} aria-hidden="true" />}</span>
      <span hidden={!open}>{label}</span>
    </button>
  );
}

/** App sidebar from the canvas (H1, H8): Play, the library, the current party, settings. No connection status (DUB-22). */
export function Sidebar({ current, go, party, server = false, off, page = "lobby", alone = false, open, toggle }: Props) {
  const common = { current, go, open, off };
  // The button moves as the sidebar folds, and the keyboard with it (DUB-217).
  const nav = useRef<HTMLElement>(null);
  const pressed = useRef(false);
  useLayoutEffect(() => { if (pressed.current) nav.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus(); pressed.current = false; }, [open]);
  const fold = toggle && <SidebarButton open={open} toggle={() => { pressed.current = true; toggle(); }} className="tp" />;
  return (
    <nav ref={nav} aria-label={t("nav.app")} className="sidebar" data-rail={!open || undefined}>
      {/* The logo does nothing: only Back goes back (Jakub, 17 Dec 02:02). */}
      {fold && (
        <div data-tauri-drag-region className="brand">
          <LogoMark /><span data-tauri-drag-region className="h2" hidden={!open}>Let&apos;s dub it!</span>
          {open && fold}
        </div>
      )}
      {!open && fold}
      {/* Play first, no Library heading (DUB-36, Jakub 19 Dec). */}
      <Item place="play" label={t("nav.play")} icon="play-tab" {...common} />
      <Item place="projects" label={t("nav.projects")} icon="projects" {...common} />
      <Item place="videos" label={t("nav.library")} icon="library" {...common} />
      {party !== null && (
        <>
          {/* A local party has no code (DUB-31). */}
          {open && <div className="sbh">{party ? t("nav.party_code", { code: party }) : t("nav.party")}</div>}
          <Item place={page} icon={PARTY_PAGES[page].icon} label={t(PARTY_PAGES[page].label)} {...common} />
        </>
      )}
      {/* The way back to a game dubbed alone, for as long as its takes are there (Jakub, 25 Dec: "there is no obvious way
          to go back to that summary screen"). */}
      {party === null && page === "result" && (
        <>
          {open && <div className="sbh">{alone ? t("nav.singleplayer") : t("nav.party")}</div>}
          <Item place="result" icon={PARTY_PAGES.result.icon} label={t(PARTY_PAGES.result.label)} {...common} />
        </>
      )}
      <span className="grow" />
      {/* Next to Settings (Jakub, 17 Dec 16:13). */}
      {server && <Item place="server" label={t("nav.server")} icon="server" {...common} tag={t("nav.running")} />}
      <Item place="settings" label={t("nav.settings")} icon="settings" {...common} />
    </nav>
  );
}
