import { useEffect } from "react";
import { Dialog, DialogProgress } from "./Dialog";
import { stepName } from "../features/speech/steps";
import type { Voicing } from "./useVoicing";

/**
 * Covers the lines editor while the project's voices are made (Jakub, 20 Dec 22:36: "whole screen grayed out ... with %
 * progress and description of whats happening"). The percent is beside the bar, as in every progress dialog (Jakub, 21 Dec
 * 01:05). Nothing under it takes clicks or keys (Jakub, 20 Dec 17:49). It covers only its nearest positioned parent: the
 * sidebar and title bar still work and keys typed there aren't taken, while the work goes on in the background (DUB-63).
 */
export function MakingVoices({ voicing }: { voicing: Voicing | null | undefined }) {
  const covered = !!voicing;
  useEffect(() => {
    if (!covered) return;
    const key = (e: KeyboardEvent) => {
      // Keys typed in the sidebar or title bar go on as usual.
      const t = e.target instanceof Element ? e.target : null;
      if (t && t !== document.body && !t.closest("[data-covered]")) return;
      e.stopPropagation(); e.preventDefault();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [covered]);
  if (!voicing) return null;
  return (
    <Dialog kind="working" role="alertdialog" title="Making the voices" pane extra={<DialogProgress percent={voicing.percent} label="Making the voices" />}>
      {stepName(voicing.step ?? "takes")}
    </Dialog>
  );
}
