import { useLayoutEffect, useRef } from "react";
import { Dialog } from "./Dialog";
import { t } from "../language";

/** Offers to make a project's voices again now (DUB-102, Jakub, 23 Dec: "let the user decide"): a plain window, not a
 *  question (Jakub, 25 Dec 18:48). It opens by itself, so it says why. */
export function AskVoices({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const later = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => later.current?.focus(), []);
  return (
    <Dialog kind={{ icon: "regenerate" }} title={t("ask_voices.title")} onClose={onNo}
      actions={<>
        <button ref={later} type="button" className="btn" onClick={onNo}>{t("ask_voices.later")}</button>
        <button type="button" className="btn pri" onClick={onYes}>{t("common.regenerate_voices")}</button>
      </>}>
      {t("ask_voices.text")}
    </Dialog>
  );
}
