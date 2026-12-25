import { useEffect, useRef } from "react";
import { Dialog } from "./Dialog";

/** Offers to make a project's voices again now (DUB-102, Jakub, 23 Dec: "let the user decide"): a plain window, not a
 *  question (Jakub, 25 Dec 18:48). It opens by itself, so it says why. */
export function AskVoices({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const later = useRef<HTMLButtonElement>(null);
  useEffect(() => later.current?.focus(), []);
  return (
    <Dialog kind={{ icon: "regenerate" }} title="Regenerate the voices" onClose={onNo}
      actions={<>
        <button ref={later} type="button" className="btn" onClick={onNo}>Not now</button>
        <button type="button" className="btn pri" onClick={onYes}>Regenerate voices</button>
      </>}>
      The project can't be dubbed until the voices match its lines. It can take a few minutes.
    </Dialog>
  );
}
