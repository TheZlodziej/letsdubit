import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SpeechPort } from "../../ports";
import { SpeechModel } from "./SpeechModel";

/**
 * Shows `children` only once every model file is here (DUB-67, Jakub, 21 Dec 19:12: "when you dont have all of the
 * models (after update) it allowed me to edit even though it should not do that (it should force me to download the
 * models first)"). Until then it covers the screen it's in (its nearest positioned parent, like the editor's Updating
 * project) with Download: the sidebar and title bar still work, and nothing under the cover takes clicks or keys.
 * Without `speech` (the web app has no models) there is nothing to wait for.
 */
export function ModelsNeeded({ speech, children }: { speech?: SpeechPort; children: ReactNode }) {
  const [ready, setReady] = useState<boolean | null>(speech ? null : true);
  useEffect(() => {
    if (!speech) return;
    let live = true;
    speech.model().then((m) => live && setReady(m.ready), () => live && setReady(false));
    return () => { live = false; };
  }, [speech]);
  const box = useRef<HTMLDivElement>(null);
  const covered = ready === false;
  useEffect(() => {
    if (!covered) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      // Keys typed in the sidebar or title bar go on as usual.
      if (t && t !== document.body && !t.closest("[data-covered]")) return;
      // Download and Stop still work from the keyboard, but the keys go no further (Space would play the video).
      e.stopPropagation();
      if (!(t && box.current?.contains(t))) e.preventDefault();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [covered]);
  if (ready) return <>{children}</>;
  if (!speech || ready === null) return null;
  return (
    <div className="ed-busy">
      <div ref={box} role="alertdialog" aria-modal={false} aria-labelledby="models-needed-h" aria-describedby="models-needed-p" className="dialog">
        <h2 id="models-needed-h" className="dialog-h">Download the models</h2>
        <p id="models-needed-p" className="dialog-p" style={{ marginBottom: 12 }}>Editing needs every speech processing model, and some are missing.</p>
        <SpeechModel speech={speech} onReady={() => setReady(true)} />
      </div>
    </div>
  );
}
