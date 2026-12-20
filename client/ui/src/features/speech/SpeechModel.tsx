import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { VOICE_SPLIT, type SpeechModelInfo, type SpeechModelState, type SpeechPort } from "../../ports";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;
/** The voice split files as a model of their own (DUB-56). */
const SPLIT: SpeechModelInfo = { id: VOICE_SPLIT, name: "Voice split", about: "Tells the voices from the music and from each other, so every character has their own. Every project needs it.", bytes: 0, ready: false, own: false };

/**
 * The lines recognition model. In New project: the chosen one, with Download
 * (progress and Stop) until it's here. In Settings (`list`): every model with
 * a short description and its size, the one in use picked, each downloaded or
 * removed, and your own model file added (Jakub, 16 Dec). With `onError` the
 * screen shows what went wrong in its status bar ("" when it's over).
 */
export function SpeechModel({ speech, onReady, list, onError }: { speech: SpeechPort; onReady?: () => void; list?: boolean; onError?: (text: string) => void }) {
  const [state, setState] = useState<SpeechModelState | null>(null);
  // The download that is running: its model, which isn't the chosen one yet when it starts.
  const [run, setRun] = useState(() => speech.running());
  const [error, setError] = useState("");
  useEffect(() => { onError?.(error); return () => onError?.(""); }, [error, onError]);
  const [removing, setRemoving] = useState<SpeechModelInfo | null>(null);
  // New project without a model: the one picked from the list to download (none at first).
  const [pick, setPick] = useState<string | null>(null);
  const reload = async () => setState(await speech.model());
  const act = async (f: () => Promise<unknown>) => {
    setError("");
    try { await f(); } catch (e) { setError(String(e)); }
    try { await reload(); } catch { /* keep what's shown */ }
  };
  const download = async (id: string) => {
    setError("");
    try {
      if (!speech.running()) {
        setRun({ id, percent: 0 });
        if (id !== VOICE_SPLIT && id !== state?.chosen) {
          await speech.choose(id);
          await reload();
        }
      }
      await speech.download(id, (percent) => setRun({ id, percent }));
      onReady?.();
    } catch (e) {
      if (String(e) !== "Stopped") setError(`The download stopped: ${String(e)}. Press Download to try again.`);
    } finally {
      setRun(null);
      try { await reload(); } catch { /* keep what's shown */ }
    }
  };
  useEffect(() => {
    let live = true;
    speech.model().then((m) => { if (live) { setState(m); setPick(m.chosen); } }, (e) => live && setError(String(e)));
    // A download started on another screen (or before leaving this one) is still running.
    const running = speech.running();
    if (running) void download(running.id);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech]);

  const chosen = state?.models.find((m) => m.id === state.chosen);
  const progress = (
    <span style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
      <span className="mono lbl" data-percent style={{ width: 40 }}>{run?.percent}%</span>
      <progress max={100} value={run?.percent ?? 0} aria-label={run?.id === VOICE_SPLIT ? "Downloading the voice split model" : "Downloading the lines recognition model"} style={{ flex: 1 }} />
      <button type="button" className="tp" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="close" /></button>
    </span>
  );

  return (
    <div data-speech-model style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {/* Not forced: a player may only want to join a game (Jakub, 20 Dec 18:01). */}
      {list && <span className="lbl">Select one of each and download it. Without both models you can't make your own projects. Joining a game works without them.</span>}
      <span className="ilb" style={{ margin: 0 }}>Lines recognition model</span>
      {!state ? <span className="lbl">{error ? "" : "Checking…"}</span> : list ? (
        <>
          <div role="radiogroup" aria-label="Lines recognition model" className="models">
            {state.models.map((m) => {
              const on = m.id === state.chosen;
              const busy = run !== null;
              return (
                <div key={m.id} className="model" data-model={m.id} data-on={on || undefined} data-busy={run?.id === m.id || undefined}>
                  <button type="button" role="radio" aria-checked={on} className="model-pick" disabled={busy}
                    onClick={() => { if (!on) void act(() => speech.choose(m.id)); }}>
                    <span className="model-dot" aria-hidden="true" />
                    <span className="model-text">
                      <span className="model-name">{m.name}<span className="lbl mono">{mb(m.bytes)}</span></span>
                      <span className="lbl">{m.about}</span>
                    </span>
                  </button>
                  <span className="model-act">
                    {run?.id === m.id ? progress
                      : m.ready
                        ? <button type="button" className="btn" disabled={busy} aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}><Icon name="trash" />Remove</button>
                        : <button type="button" className={on ? "btn pri" : "btn"} disabled={busy} aria-label={`Download ${m.name}`} onClick={() => void download(m.id)}>Download</button>}
                  </span>
                </div>
              );
            })}
          </div>
          {state.ready === false && chosen?.ready && state.bytes > state.split.left && !run && (
            <span className="lbl">The voice files ({mb(state.bytes - state.split.left)}) are still needed.
              <button type="button" className="btn" style={{ marginLeft: 8 }} onClick={() => void download(chosen.id)}>Download</button></span>
          )}
          {speech.addOwn && (
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button type="button" className="btn" disabled={!!run} onClick={() => void act(() => speech.addOwn!())}><Icon name="plus" />Add a model file</button>
              <span className="lbl">A Whisper model for whisper.cpp (.bin)</span>
            </span>
          )}
          {/* Its own model with its own Download and Remove (Jakub, 20 Dec 17:55: "the model is not show, there is no
              option to remove it, the progress went to current lines-recognition model"). */}
          <span className="ilb" style={{ margin: "8px 0 0" }}>Voice split model</span>
          {/* A list to select from like the lines models, though there is only one (Jakub, 20 Dec 18:01). */}
          <div role="radiogroup" aria-label="Voice split model" className="models">
            <div className="model" data-model={VOICE_SPLIT} data-on data-busy={run?.id === VOICE_SPLIT || undefined}>
              <button type="button" role="radio" aria-checked className="model-pick" disabled={!!run}>
                <span className="model-dot" aria-hidden="true" />
                <span className="model-text">
                  <span className="model-name">{SPLIT.name}<span className="lbl mono">{mb(state.split.bytes)}</span></span>
                  <span className="lbl">{SPLIT.about}</span>
                </span>
              </button>
              <span className="model-act">
                {run?.id === VOICE_SPLIT ? progress
                  : state.split.left === 0
                    ? <button type="button" className="btn" disabled={!!run} aria-label={`Remove ${SPLIT.name}`} onClick={() => setRemoving({ ...SPLIT, bytes: state.split.bytes })}><Icon name="trash" />Remove</button>
                    : <button type="button" className="btn pri" disabled={!!run} aria-label={`Download ${SPLIT.name}`} onClick={() => void download(VOICE_SPLIT)}>Download</button>}
              </span>
            </div>
          </div>
        </>
      ) : state.ready ? (
        <span className="lbl">{chosen?.name}, downloaded ({mb(state.bytes)})</span>
      ) : !run ? (
        // No model yet: pick one from the list, then download it (Jakub, 16 Dec: "Do not suggest any models").
        <>
          <span className="lbl">Pick a model to find the lines with, then download it.</span>
          {state.split.left > 0 && <span className="lbl">The voice split model ({mb(state.split.left)}) downloads with it: every project needs it.</span>}
          <div role="radiogroup" aria-label="Lines recognition model" className="models">
            {state.models.map((m) => (
              <div key={m.id} className="model" data-model={m.id} data-on={pick === m.id || undefined}>
                <button type="button" role="radio" aria-checked={pick === m.id} className="model-pick" onClick={() => setPick(m.id)}>
                  <span className="model-dot" aria-hidden="true" />
                  <span className="model-text">
                    <span className="model-name">{m.name}<span className="lbl mono">{mb(m.bytes)}</span></span>
                    <span className="lbl">{m.about}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
          <span style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="btn pri" disabled={!pick} onClick={() => void download(pick!)}>
              {pick ? `Download ${state.models.find((m) => m.id === pick)?.name}` : "Download"}
            </button>
          </span>
        </>
      ) : <span style={{ display: "flex" }}>{progress}</span>}
      {error && !onError && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
      {removing && (
        <ConfirmDialog title={`Remove ${removing.name}?`} yes="Remove model" no="Cancel"
          onYes={() => { const m = removing; setRemoving(null); void act(() => speech.remove(m.id)); }} onNo={() => setRemoving(null)}>
          {`It frees ${mb(removing.bytes)}.${removing.id === VOICE_SPLIT ? " New projects can't be made until you download it again." : removing.id === state?.chosen ? " New projects can't find their lines until you download it again or pick another model." : ""}${removing.own ? " You can add the file again later." : ""}`}
        </ConfirmDialog>
      )}
    </div>
  );
}
