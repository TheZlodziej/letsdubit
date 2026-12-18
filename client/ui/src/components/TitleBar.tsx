import { useState } from "react";
import type { WindowPort } from "../ports";
import { Icon, LogoMark } from "./Icon";

/** Title bar from the canvas: wordmark, centred title, window controls (desktop only). */
export function TitleBar({ title = "", window, arrows = false, onBack, backTo, onForward, forwardTo }: {
  /** Back and Forward show where the app has history (not in the setup wizard, which has its own Back). */
  title?: string; window?: WindowPort; arrows?: boolean; onBack?: () => void; backTo?: string; onForward?: () => void; forwardTo?: string;
}) {
  // Hovering Back or Forward shows where it goes in the bar (DUB-28).
  const [hover, setHover] = useState<"back" | "forward" | null>(null);
  const where = backTo ? `Back to ${backTo}` : "Back";
  const ahead = forwardTo ? `Forward to ${forwardTo}` : "Forward";
  return (
    <header data-tauri-drag-region className="titlebar">
      {/* The logo does nothing: only Back goes back (Jakub, 17 Dec 02:02). */}
      <span data-tauri-drag-region className="titlebar-home">
        <LogoMark />Let&apos;s dub it!
      </span>
      <span className="titlebar-back">
        {/* Side by side like a browser's, off when there's nowhere to go (Jakub, 17 Dec 02:17). */}
        {arrows && <>
        <button type="button" className="wc" aria-label="Back" title={onBack ? where : undefined} disabled={!onBack} onClick={() => { setHover(null); onBack?.(); }}
          onMouseEnter={() => setHover("back")} onMouseLeave={() => setHover(null)}><Icon name="back" size={14} thin /></button>
        <button type="button" className="wc" aria-label="Forward" title={onForward ? ahead : undefined} disabled={!onForward} onClick={() => { setHover(null); onForward?.(); }}
          onMouseEnter={() => setHover("forward")} onMouseLeave={() => setHover(null)}><Icon name="right" size={14} thin /></button>
        </>}
      </span>
      <span data-tauri-drag-region className="titlebar-title">{hover === "back" && onBack ? where : hover === "forward" && onForward ? ahead : title}</span>
      <span className="titlebar-controls">
        {window && (
          <>
            <button type="button" className="wc" aria-label="Minimise" onClick={() => window.minimise()}><Icon name="minimise" size={14} thin /></button>
            <button type="button" className="wc" aria-label="Maximise" onClick={() => window.toggleMaximise()}><Icon name="maximise" size={14} thin /></button>
            <button type="button" className="wc x" aria-label="Close" onClick={() => window.close()}><Icon name="close" size={14} thin /></button>
          </>
        )}
      </span>
    </header>
  );
}
