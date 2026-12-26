import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useRef, useState } from "react";
import { Marked } from "../../components/SettingRow";
import { Status } from "../../components/Status";
import { useNotify } from "../notifications/NotifyContext";
import { Icon } from "../../components/Icon";
import type { SpeechModelState, SpeechPort } from "../../ports";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

/** What Download gets, each with its size in bytes as `client/core/src/speech.rs` has it (Jakub, 20 Dec 18:12: only
 *  the largest lines model, and one Download for all of them; 18:35: "only 2 models are mentioned but you said there
 *  were 5. Can you mention all of them then?"). One list with no headings between them: he struck "Lines
 *  recognition" and "Voice split" out (20 Dec 20:09). Largest first (20:11). */
export const MODELS: [name: string, about: string, bytes: number, path: string][] = [
  ["Whisper Large v3 Turbo", "Writes down what is said, in about 100 languages.", 574_041_195, "ggml-large-v3-turbo-q5_0.bin"],
  ["MossFormer2", "Tells two people talking at once apart, so every character has their own voice.", 232_495_744, "mossformer2_ss_16k.onnx"],
  ["UVR MDX-Net", "Tells the voices from the music and the effects.", 66_762_795, "UVR-MDX-NET-Voc_FT.onnx"],
  ["CAM++", "Tells whose voice it is, so lines go to the right character.", 29_596_979, "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx"],
  ["Pyannote Segmentation 3.0", "Finds where each person speaks.", 6_958_444, "sherpa-onnx-pyannote-segmentation-3-0/model.onnx"],
];

/**
 * The models a project is made with: lines recognition and voice split, downloaded and removed together. In New
 * project: Download (progress and Stop) until they're here. In Settings and the setup wizard (`list`): what each one
 * is for, the size, and Download or Remove. Nothing is forced there: a player may only want to join a game (Jakub,
 * 20 Dec 18:01), and only the wizard says so (`explain`), under the list (Jakub, 20 Dec 20:09): Settings shows the list alone (20:06). With `onError` the screen shows what went wrong in its status bar ("" when it's over).
 */
export function SpeechModel({ speech, onReady, list, explain, onError, what = "Finding the lines and splitting the voices" }: { speech: SpeechPort; /** What can't be done without them. */ what?: string; onReady?: () => void; list?: boolean; explain?: boolean; onError?: (text: string) => void }) {
  const [state, setState] = useState<SpeechModelState | null>(null);
  const [run, setRun] = useState(() => speech.running());
  const [error, setError] = useState("");
  useEffect(() => { onError?.(error); return () => onError?.(""); }, [error, onError]);
  const [removing, setRemoving] = useState(false);
  const reload = async () => setState(await speech.model());
  // A download goes on when you open another screen: a notification says how it ended.
  const notify = useNotify();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const download = async () => {
    setError("");
    try {
      if (!speech.running()) setRun({ percent: 0, files: {} });
      await speech.download(setRun);
      onReady?.();
      notify({ kind: "ok", title: "Models downloaded", key: "models", to: "settings" }, here.current);
    } catch (e) {
      if (String(e) === "Stopped") return;
      setError(`The download stopped: ${String(e)}. Press Download to try again.`);
      notify({ kind: "err", title: "The download stopped", text: "Press Download to try again.", key: "models", to: "settings" }, here.current);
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

  // The files download at the same time and each status shows its own percent, then Ready once its file is here
  // (Jakub, 20 Dec 20:15: "I thought it would update it live (either percentage of each or update to ready once it
  // downloads"; 20:19: "why arent they downloading asynchronously???"): what's here is asked again when a file is done.
  const landed = run ? Object.values(run.files).filter((p) => p === 100).length : 0;
  useEffect(() => {
    if (landed) reload().catch(() => { /* keep what's shown */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  const besideDownload = !!error && !onError && !list && !run && !!state && !state.ready;
  const bar = <progress max={100} value={run?.percent ?? 0} aria-label="Downloading the models" />;
  const stop = <button type="button" className="tp" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="stop" /></button>;

  return (
    <div data-speech-model className="col speech">
      {!state ? <span className="lbl">{error ? "" : "Checking…"}</span> : list ? (
        <>
          <div role="group" aria-label="Speech processing models" className="models">
            {MODELS.map(([name, about, bytes, path]) => {
              const at = !state.missing.includes(path) || run?.files[path] === 100 ? "ready" : run ? "downloading" : "missing";
              return (
                <div key={name} className="model" data-file={name}>
                  <div className="col grow">
                    <span className="row"><span className="b"><Marked text={name} /></span><span className="count">{mb(bytes)}</span></span>
                    <span className="model-about">{about}</span>
                  </div>
                  <Status is={at} text={at === "downloading" && run ? `Downloading ${run.files[path] ?? 0}%` : undefined} />
                </div>
              );
            })}
            <div className="model tight" data-model="models" data-busy={run ? true : undefined}>
              <span className={run ? "b" : "b grow"}>{run ? "Downloading models" : state.ready ? "All models are ready" : state.left < state.bytes ? "Some models are missing" : "No models yet"}</span>
              {run && <><span className="mono lbl" data-percent>{run.percent}%</span>{bar}</>}
              <span className="count">{mb(state.ready || run ? state.bytes : state.left)}</span>
              {run ? stop
                : state.ready
                  ? <button type="button" className="btn" aria-label="Remove models" onClick={() => setRemoving(true)}><Icon name="trash" />Remove</button>
                  : <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}><Icon name="download" />Download</button>}
            </div>
          </div>
          {explain && <p className="lbl" data-explain>Required to create your own projects. You don't need them to join a game.</p>}
        </>
      ) : state.ready ? (
        <span className="lbl">Models downloaded ({mb(state.bytes)})</span>
      ) : !run ? (
        <>
          <span className="lbl">{what} needs the models ({mb(state.left)}).</span>
          {/* What went wrong is under the words and beside the button, where nothing moves for it (Jakub, 25 Dec 23:17). */}
          <span className="row" style={{ justifyContent: "flex-end" }}>
            {besideDownload && <span role="alert" id="models-e" className="err grow" title={error}>{error}</span>}
            <button type="button" className="btn pri" aria-describedby={besideDownload ? "models-e" : undefined} aria-label="Download models" onClick={() => void download()}><Icon name="download" />Download</button>
          </span>
        </>
      ) : <span className="row"><span className="lbl">Downloading the models, <span data-percent>{run.percent}%</span></span>{bar}{stop}</span>}
      {error && !onError && !besideDownload && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
      {removing && state && (
        <ConfirmDialog kind="delete" title="Remove the models?" yes="Remove models" no="Cancel"
          onYes={() => { setRemoving(false); void remove(); }} onNo={() => setRemoving(false)}>
          {`It frees ${mb(state.bytes)}. New projects can't be made until you download them again.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
