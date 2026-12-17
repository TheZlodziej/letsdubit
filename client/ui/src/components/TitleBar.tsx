import { useState } from "react";
import type { WindowPort } from "../ports";
import { Icon, LogoMark } from "./Icon";

/** Title bar from the canvas: wordmark, centred title, window controls (desktop only). */
export function TitleBar({ title = "", window, onHome, onBack, backTo }: { title?: string; window?: WindowPort; onHome?: () => void; onBack?: () => void; backTo?: string }) {
  // Hovering Back shows where it goes in the bar (DUB-28).
  const [hover, setHover] = useState(false);
  const where = backTo ? `Back to ${backTo}` : "Back";
  return (
    <header data-tauri-drag-region className="titlebar">
      <a href="#home" aria-label="Home" className="titlebar-home"
        onClick={(e) => { e.preventDefault(); onHome?.(); }}>
        <LogoMark />Let&apos;s dub it!
      </a>
      <span className="titlebar-back">
        {onBack && <button type="button" className="wc" aria-label="Back" title={where} onClick={() => { setHover(false); onBack(); }}
          onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}><Icon name="back" size={14} thin /></button>}
      </span>
      <span data-tauri-drag-region className="titlebar-title">{hover && onBack ? where : title}</span>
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
