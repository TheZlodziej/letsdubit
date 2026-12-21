import { useEffect, useRef } from "react";
import type { Saved } from "../ports";

/**
 * Says a player's download is saved and which tab lists it (Jakub, 21 Dec 19:07: "should be popup window that tells
 * you that you saved it ... and that it's available in corresponding tabs"). OK or Escape closes it.
 */
export function SavedDialog({ saved, onClose }: { saved: Saved & { tab: string }; onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="saved-h" aria-describedby="saved-p" className="dialog">
        <h2 id="saved-h" className="dialog-h">{saved.already ? `Already in ${saved.tab}` : `Saved to ${saved.tab}`}</h2>
        <p id="saved-p" className="dialog-p">
          {saved.already ? <><b>{saved.name}</b> is already in {saved.tab}.</> : <>You’ll find <b>{saved.name}</b> in {saved.tab}.</>}
        </p>
        <div className="dialog-actions">
          <button ref={ok} type="button" className="btn pri" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>
  );
}
