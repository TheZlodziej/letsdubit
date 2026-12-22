import { useEffect, useRef } from "react";
import { Dialog } from "./Dialog";
import type { Saved } from "../ports";

/**
 * Says a player's download is saved and which tab lists it (Jakub, 21 Dec 19:07: "should be popup window that tells
 * you that you saved it ... and that it's available in corresponding tabs"). OK, Close or Escape closes it.
 */
export function SavedDialog({ saved, onClose }: { saved: Saved & { tab: string }; onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <Dialog kind="done" title={saved.already ? `Already in ${saved.tab}` : `Saved to ${saved.tab}`} onClose={onClose}
      actions={<button ref={ok} type="button" className="btn pri" onClick={onClose}>OK</button>}>
      {saved.already ? <><b>{saved.name}</b> is already in {saved.tab}.</> : <>You’ll find <b>{saved.name}</b> in {saved.tab}.</>}
    </Dialog>
  );
}
