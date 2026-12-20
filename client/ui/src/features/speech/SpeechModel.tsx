import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useState } from "react";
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
  ["UVR MDX-Net", "Tells the voices from the music and the effects.", 29_704_738, "UVR_MDXNET_9482.onnx"],
  ["CAM++", "Tells whose voice it is, so lines go to the right character.", 29_596_979, "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx"],
  ["Pyannote Segmentation 3.0", "Finds where each person speaks.", 6_958_444, "sherpa-onnx-pyannote-segmentation-3-0/model.onnx"],
];
/** What the pill on a model says (Jakub, 20 Dec 18:36: "show which one is ready"). */
const STATE = { ready: "Ready", downloading: "Downloading", waiting: "Waiting", none: "Not downloaded" } as const;
/** The files that were missing when a port's download began, in the order they download: the download's percent is
 *  over these, so each file's own percent comes from it. Kept here so it outlives the screen that started it. */
const started = new WeakMap<SpeechPort, string[]>();
const size = (path: string) => MODELS.find((m) => m[3] === path)?.[2] ?? 0;

/**
 * The models a project is made with: lines recognition and voice split, downloaded and removed together. In New
 * project: Download (progress and Stop) until they're here. In Settings and the setup wizard (`list`): what each one
 * is for, the size, and Download or Remove. Nothing is forced there: a player may only want to join a game (Jakub,
 * 20 Dec 18:01), and only the wizard says so (`explain`), under the list (Jakub, 20 Dec 20:09): Settings shows the list alone (20:06). With `onError` the screen shows what went wrong in its status bar ("" when it's over).
 */
export function SpeechModel({ speech, onReady, list, explain, onError }: { speech: SpeechPort; onReady?: () => void; list?: boolean; explain?: boolean; onError?: (text: string) => void }) {
  const [state, setState] = useState<SpeechModelState | null>(null);
  const [run, setRun] = useState(() => speech.running());
  const [error, setError] = useState("");
  useEffect(() => { onError?.(error); return () => onError?.(""); }, [error, onError]);
  const [removing, setRemoving] = useState(false);
  const reload = async () => setState(await speech.model());
  const download = async () => {
    setError("");
    try {
      if (!speech.running()) {
        setRun({ percent: 0 });
        if (state) started.set(speech, state.missing);
      }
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

  // The files download one after another, so each pill moves on its own (Jakub, 20 Dec 20:15: "I thought it would
  // update it live (either percentage of each or update to ready once it downloads"): what's here is asked again as
  // the download moves, the first file still missing is the one downloading, and the rest wait.
  const percent = run?.percent;
  useEffect(() => {
    if (percent !== undefined) reload().catch(() => { /* keep what's shown */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [percent]);
  const now = run && state ? state.missing[0] : undefined;
  const todo = started.get(speech) ?? [];
  const before = now ? todo.slice(0, todo.indexOf(now)).reduce((a, p) => a + size(p), 0) : 0;
  const got = (run?.percent ?? 0) / 100 * todo.reduce((a, p) => a + size(p), 0) - before;
  const own = now && todo.includes(now) ? `${Math.max(0, Math.min(100, Math.floor(got * 100 / size(now))))}%` : STATE.downloading;

  const progress = (
    <span style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
      <span className="mono lbl" data-percent style={{ width: 40 }}>{run?.percent}%</span>
      <progress max={100} value={run?.percent ?? 0} aria-label="Downloading the models" style={{ flex: 1 }} />
      <button type="button" className="tp" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="close" /></button>
    </span>
  );

  return (
    <div data-speech-model style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="ilb" style={{ margin: 0 }}>Speech processing models</span>
      {!state ? <span className="lbl">{error ? "" : "Checking…"}</span> : list ? (
        <>
          <div className="models">
            {MODELS.map(([name, about, bytes, path]) => {
              const at = !state.missing.includes(path) ? "ready" : !run ? "none" : path === now ? "downloading" : "waiting";
              return (
                <div key={name} className="model" data-file={name}>
                  <span className="model-text" style={{ flex: 1 }}>
                    <span className="model-name">{name}<span className="lbl mono">{mb(bytes)}</span></span>
                    <span className="lbl">{about}</span>
                  </span>
                  <span className="pill" data-state={at}>{at === "downloading" ? own : STATE[at]}</span>
                </div>
              );
            })}
            <div className="model" data-model="models" data-busy={run ? true : undefined}>
              <span className="model-text" style={{ flex: 1 }}>
                <span className="model-name">{run ? "Downloading models" : state.ready ? "All models are ready" : state.left < state.bytes ? "Some models are missing" : "No models yet"}</span>
              </span>
              <span className="lbl mono">{mb(state.ready || run ? state.bytes : state.left)}</span>
              <span className="model-act">
                {run ? progress
                  : state.ready
                    ? <button type="button" className="btn" aria-label="Remove models" onClick={() => setRemoving(true)}><Icon name="trash" />Remove</button>
                    : <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}>Download</button>}
              </span>
            </div>
          </div>
          {explain && <span className="lbl" data-explain>Required to create your own projects. You don't need them to join a game.</span>}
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
