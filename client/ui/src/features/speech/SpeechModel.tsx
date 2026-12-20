import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import type { SpeechModelState, SpeechPort } from "../../ports";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

/** What Download gets (Jakub, 20 Dec 18:12: only the largest lines model, and one Download for all of them). */
const MODELS: [string, string][] = [
  ["Lines recognition", "Whisper Large v3 Turbo writes down what is said, in about 100 languages, and tells the characters apart."],
  ["Voice split", "Tells the voices from the music and from each other, so every character has their own."],
];

/**
 * The models a project is made with: lines recognition and voice split, downloaded and removed together. In New
 * project: Download (progress and Stop) until they're here. In Settings and the setup wizard (`list`): what each one
 * is for, the size, and Download or Remove. Nothing is forced there: a player may only want to join a game (Jakub,
 * 20 Dec 18:01). With `onError` the screen shows what went wrong in its status bar ("" when it's over).
 */
export function SpeechModel({ speech, onReady, list, onError }: { speech: SpeechPort; onReady?: () => void; list?: boolean; onError?: (text: string) => void }) {
  const [state, setState] = useState<SpeechModelState | null>(null);
  const [run, setRun] = useState(() => speech.running());
  const [error, setError] = useState("");
  useEffect(() => { onError?.(error); return () => onError?.(""); }, [error, onError]);
  const [removing, setRemoving] = useState(false);
  const reload = async () => setState(await speech.model());
  const download = async () => {
    setError("");
    try {
      if (!speech.running()) setRun({ percent: 0 });
      await speech.download((percent) => setRun({ percent }));
      onReady?.();
    } catch (e) {
      if (String(e) !== "Stopped") setError(`The download stopped: ${String(e)}. Press Download to try again.`);
    } finally {
      setRun(null);
      try { await reload(); } catch { /* keep what's shown */ }
    }
  };
  const remove = async () => {
    setError("");
    try { await speech.remove(); } catch (e) { setError(String(e)); }
    try { await reload(); } catch { /* keep what's shown */ }
  };
  useEffect(() => {
    let live = true;
    speech.model().then((m) => live && setState(m), (e) => live && setError(String(e)));
    // A download started on another screen (or before leaving this one) is still running.
    if (speech.running()) void download();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech]);

  const progress = (
    <span style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
      <span className="mono lbl" data-percent style={{ width: 40 }}>{run?.percent}%</span>
      <progress max={100} value={run?.percent ?? 0} aria-label="Downloading the models" style={{ flex: 1 }} />
      <button type="button" className="tp" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="close" /></button>
    </span>
  );
  const need = "Needed to make your own projects. Joining a game works without them.";

  return (
    <div data-speech-model style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="ilb" style={{ margin: 0 }}>Lines recognition and voice split</span>
      {!state ? <span className="lbl">{error ? "" : "Checking…"}</span> : list ? (
        <>
          <span className="lbl">{need}</span>
          <div className="models">
            {MODELS.map(([name, about]) => (
              <div key={name} className="model">
                <span className="model-text">
                  <span className="model-name">{name}</span>
                  <span className="lbl">{about}</span>
                </span>
              </div>
            ))}
            <div className="model" data-model="models" data-busy={run ? true : undefined}>
              <span className="model-text" style={{ flex: 1 }}>
                <span className="model-name">{state.ready ? "Downloaded" : state.left < state.bytes ? "Partly downloaded" : "Not downloaded"}<span className="lbl mono">{mb(state.ready || run ? state.bytes : state.left)}</span></span>
              </span>
              <span className="model-act">
                {run ? progress
                  : state.ready
                    ? <button type="button" className="btn" aria-label="Remove models" onClick={() => setRemoving(true)}><Icon name="trash" />Remove</button>
                    : <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}>Download</button>}
              </span>
            </div>
          </div>
        </>
      ) : state.ready ? (
        <span className="lbl">Models downloaded ({mb(state.bytes)})</span>
      ) : !run ? (
        <>
          <span className="lbl">Finding the lines and splitting the voices needs the models ({mb(state.left)}).</span>
          <span style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}>Download</button>
          </span>
        </>
      ) : <span style={{ display: "flex" }}>{progress}</span>}
      {error && !onError && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
      {removing && state && (
        <ConfirmDialog title="Remove the models?" yes="Remove models" no="Cancel"
          onYes={() => { setRemoving(false); void remove(); }} onNo={() => setRemoving(false)}>
          {`It frees ${mb(state.bytes)}. New projects can't be made until you download them again.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
