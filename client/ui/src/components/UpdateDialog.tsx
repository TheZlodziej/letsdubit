import { useEffect, useRef, useState } from "react";
import type { UpdateOffer, UpdatesPort } from "../ports";

/**
 * A newer version of the app (DUB-36): Later, or Update and restart, which downloads it with the percent showing.
 * Built from the sheet's dialog, like Leave without saving.
 */
export function UpdateDialog({ offer, updates, onClose }: { offer: UpdateOffer; updates: UpdatesPort; onClose: () => void }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = useRef<HTMLButtonElement>(null);
  const busy = percent !== null && !error;
  useEffect(() => {
    go.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [busy, onClose]);
  const install = () => {
    setPercent(0);
    updates.install(setPercent).catch((e) => setError(String(e)));
  };
  return (
    <div className="overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="update-h" aria-describedby="update-p" className="dialog">
        <h2 id="update-h" className="dialog-h">Update available</h2>
        <p id="update-p" className="dialog-p" aria-live="polite">
          {error ? `Couldn't update: ${error}`
            : busy ? `Downloading… ${percent}%`
            : <>Let's dub it! {offer.version} is out (you have {offer.current}). The app restarts to finish.</>}
        </p>
        <div className="dialog-actions">
          {error
            ? <button type="button" className="btn pri" onClick={onClose}>Close</button>
            : <>
                <button type="button" className="btn" disabled={busy} onClick={onClose}>Later</button>
                <button ref={go} type="button" className="btn pri" disabled={busy} onClick={install}>Update and restart</button>
              </>}
        </div>
      </div>
    </div>
  );
}
