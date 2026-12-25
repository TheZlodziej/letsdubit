import { useEffect, useRef, useState } from "react";
import { Dialog, DialogProgress } from "./Dialog";
import { WhatsNew } from "./WhatsNew";
import type { UpdateOffer, UpdatesPort } from "../ports";

/** A newer version of the app (DUB-37): Later, or Update and restart, which downloads it with the percent showing. */
export function UpdateDialog({ offer, updates, onClose }: { offer: UpdateOffer; updates: UpdatesPort; onClose: () => void }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = useRef<HTMLButtonElement>(null);
  const busy = percent !== null && !error;
  useEffect(() => go.current?.focus(), [busy]);
  // Every platform updates in the app; the release page is there for anyone who'd rather download it (Jakub, 19 Dec).
  const page = offer.page && <button type="button" className="path-link" title={offer.page} onClick={() => updates.openPage()}>release page</button>;
  const install = () => {
    setPercent(0);
    updates.install(setPercent).catch((e) => setError(String(e)));
  };
  return (
    <Dialog kind={busy ? "working" : error ? "failed" : { icon: "download" }} role="alertdialog" title="Update available" onClose={busy ? undefined : onClose}
      extra={!error && <>
        {offer.news && <WhatsNew text={offer.news} />}
        {busy && <DialogProgress percent={percent} label="Downloading the update" />}
      </>}
      actions={error
        ? <button type="button" className="btn pri" onClick={onClose}>OK</button>
        : <>
            <button type="button" className="btn" disabled={busy} onClick={onClose}>Later</button>
            <button ref={go} type="button" className="btn pri" disabled={busy} onClick={install}>Update and restart</button>
          </>}>
      {error ? <>Couldn't update: {error.replace(/\.$/, "")}.{page && <> Download it from the {page} instead.</>}</>
        : busy ? <span aria-live="polite">{`Downloading… ${percent}%`}</span>
        : <>Let's dub it! {offer.version} is out (you have {offer.current}). The app restarts to finish.{page && <> Or download it from the {page}.</>}</>}
    </Dialog>
  );
}
