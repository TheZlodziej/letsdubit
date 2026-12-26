import { useLayoutEffect, useRef } from "react";
import { Dialog } from "./Dialog";
import type { Saved } from "../ports";
import { t, tWith } from "../language";

/**
 * Says a player's download is saved and which tab lists it (Jakub, 21 Dec 19:07: "should be popup window that tells
 * you that you saved it ... and that it's available in corresponding tabs"). OK, Close or Escape closes it.
 */
export function SavedDialog({ saved, onClose }: { saved: Saved & { tab: string }; onClose: () => void }) {
  const tab = saved.tab === "Library" ? "library" : "projects";
  const ok = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => ok.current?.focus(), []);
  return (
    <Dialog kind="done" title={t(`saved.${saved.already ? "in" : "to"}_${tab}`)} onClose={onClose}
      actions={<button ref={ok} type="button" className="btn pri" onClick={onClose}>{t("common.ok")}</button>}>
      {tWith(`saved.text_${saved.already ? "in" : "to"}_${tab}`, { name: <b>{saved.name}</b> })}
    </Dialog>
  );
}
