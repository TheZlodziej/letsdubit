import { useLayoutEffect, useRef, useState } from "react";
import { Dialog, DialogProgress } from "./Dialog";
import { WhatsNew } from "./WhatsNew";
import type { UpdateOffer, UpdatesPort } from "../ports";
import { t, tWith, reason } from "../language";

/** A newer version of the app (DUB-37): Later, or Update and restart, which downloads it with the percent showing. */
export function UpdateDialog({ offer, updates, onClose }: { offer: UpdateOffer; updates: UpdatesPort; onClose: () => void }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = useRef<HTMLButtonElement>(null);
  const busy = percent !== null && !error;
  useLayoutEffect(() => go.current?.focus(), [busy]);
  // Every platform updates in the app; the release page is there for anyone who'd rather download it (Jakub, 19 Dec).
  const page = offer.page && <button type="button" className="path-link" title={offer.page} onClick={() => updates.openPage()}>{t("update.page")}</button>;
  const install = () => {
    setPercent(0);
    updates.install(setPercent).catch((e) => setError(reason(e)));
  };
  return (
    <Dialog kind={busy ? "working" : error ? "failed" : { icon: "download" }} role="alertdialog" title={t("update.title")} onClose={busy ? undefined : onClose}
      extra={!error && <>
        {offer.news && <WhatsNew text={offer.news} />}
        {busy && <DialogProgress percent={percent} label={t("update.downloading_label")} />}
      </>}
      actions={error
        ? <button type="button" className="btn pri" onClick={onClose}>{t("common.ok")}</button>
        : <>
            <button type="button" className="btn" disabled={busy} onClick={onClose}>{t("update.later")}</button>
            <button ref={go} type="button" className="btn pri" disabled={busy} onClick={install}>{t("update.go")}</button>
          </>}>
      {error ? <>{t("update.failed", { reason: error })}{page && <> {tWith("update.instead", { page })}</>}</>
        : busy ? <span aria-live="polite">{t("update.downloading")}</span>
        : <>{t("update.offer", { version: offer.version, current: offer.current })}{page && <> {tWith("update.or_page", { page })}</>}</>}
    </Dialog>
  );
}
