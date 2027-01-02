import { useEffect, type ReactNode } from "react";
import { Dialog, DialogProgress } from "./Dialog";
import { stepName } from "../features/speech/steps";
import type { Voicing } from "./useVoicing";
import { t } from "../language";

/**
 * Covers the lines editor while the project's voices are made (Jakub, 20 Dec 22:36: "whole screen grayed out ... with %
 * progress and description of whats happening"). The percent is beside the bar, as in every progress dialog (Jakub, 21 Dec
 * 01:05). Nothing under it takes clicks or keys (Jakub, 20 Dec 17:49). It covers only its nearest positioned parent: the
 * sidebar and title bar still work and keys typed there aren't taken, while the work goes on in the background (DUB-63).
 * One dialog at a time (DUB-104): nothing of its own while `asking`, and `children` only when no voices are being made.
 */
export function MakingVoices({ voicing, asking = false, children }: {
  voicing: Voicing | null | undefined;
  /** A question is open: it goes first, and takes its own keys. */
  asking?: boolean;
  /** Another dialog, which waits for the voices: a cut's progress, or the question about the voices. */
  children?: ReactNode;
}) {
  const covered = !!voicing && !asking;
  useEffect(() => {
    if (!covered) return;
    const key = (e: KeyboardEvent) => {
      // Keys typed in the sidebar or title bar go on as usual.
      const t = e.target instanceof Element ? e.target : null;
      if (t && t !== document.body && !t.matches(".content") && !t.closest("[data-covered]")) return;
      e.stopPropagation(); e.preventDefault();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [covered]);
  if (asking) return null;
  if (!voicing) return children;
  return (
    <Dialog kind="working" role="alertdialog" title={t("voices.making")} pane extra={<DialogProgress percent={voicing.percent} label={t("voices.making")} />}>
      {stepName(voicing.step ?? "takes")}
    </Dialog>
  );
}
