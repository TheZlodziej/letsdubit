import { useState, type ReactNode } from "react";
import type { WindowPort } from "../ports";
import { Icon, LogoMark } from "./Icon";

/** The bar over every screen: Back and Forward, the title in the middle, the bell and the window's buttons (Windows and Linux; a Mac draws its own). */
export function TitleBar({ title = "", window, brand = false, arrows = false, onBack, backTo, onForward, forwardTo, sidebarButton, children }: {
  title?: string; window?: WindowPort;
  /** The logo and name, where there is no sidebar to show them. A Mac's bar always has them, on the right (DUB-91). */
  brand?: boolean;
  /** Back and Forward show where the app has history (not in the setup wizard, which has its own Back). */
  arrows?: boolean; onBack?: () => void; backTo?: string; onForward?: () => void; forwardTo?: string;
  /** On a Mac, before Back and Forward (DUB-91). */
  sidebarButton?: ReactNode;
  /** Before the window's buttons: the bell. */
  children?: ReactNode;
}) {
  // Hovering Back or Forward shows where it goes in the bar (DUB-28).
  const [hover, setHover] = useState<"back" | "forward" | null>(null);
  const mac = !!window?.system;
  const where = backTo ? `Back to ${backTo}` : "Back";
  const ahead = forwardTo ? `Forward to ${forwardTo}` : "Forward";
  return (
    <header data-tauri-drag-region className="titlebar" data-web={!window || undefined}>
      <span data-tauri-drag-region className="titlebar-back">
        {brand && !mac && <span data-tauri-drag-region className="titlebar-brand"><LogoMark /><span data-tauri-drag-region className="h2">Let&apos;s dub it!</span></span>}
        {sidebarButton}
        {/* Side by side like a browser's, off when there's nowhere to go (Jakub, 17 Dec 02:17). */}
        {arrows && <>
          <button type="button" className="wc" aria-label="Back" title={onBack ? where : undefined} disabled={!onBack} onClick={() => { setHover(null); onBack?.(); }}
            onMouseEnter={() => setHover("back")} onMouseLeave={() => setHover(null)}><Icon name="back" size={18} /></button>
          <button type="button" className="wc" aria-label="Forward" title={onForward ? ahead : undefined} disabled={!onForward} onClick={() => { setHover(null); onForward?.(); }}
            onMouseEnter={() => setHover("forward")} onMouseLeave={() => setHover(null)}><Icon name="forward" size={18} /></button>
        </>}
      </span>
      <span data-tauri-drag-region className="titlebar-title">{hover === "back" && onBack ? where : hover === "forward" && onForward ? ahead : title}</span>
      <span className="titlebar-controls">
        {children}
        {mac && <span data-tauri-drag-region className="titlebar-logo"><LogoMark size={18} /><span data-tauri-drag-region>Let&apos;s dub it!</span></span>}
        {window && !mac && (
          <>
            {children && <span className="vline" />}
            <span className="window-buttons">
              <button type="button" className="wc" aria-label="Minimise" onClick={() => window.minimise()}><Icon name="minimise" /></button>
              <button type="button" className="wc" aria-label="Maximise" onClick={() => window.toggleMaximise()}><Icon name="maximise" /></button>
              <button type="button" className="wc x" aria-label="Close" onClick={() => window.close()}><Icon name="close" /></button>
            </span>
          </>
        )}
      </span>
    </header>
  );
}
