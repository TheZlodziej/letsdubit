import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useState } from "react";
import { Marked } from "../../components/SettingRow";
import { Status } from "../../components/Status";
import { Icon } from "../../components/Icon";
import type { SpeechPort } from "../../ports";
import { mb } from "./mb";
import { useModels } from "./useModels";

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
 * The models a project is made with: lines recognition and voice split, downloaded and removed together. The list in
 * Settings and the setup wizard: what each one is for, the size, and Download (progress and Stop) or Remove. Nothing is
 * forced there: a player may only want to join a game (Jakub, 20 Dec 18:01), and only the wizard says so (`explain`),
 * under the list (Jakub, 20 Dec 20:09): Settings shows the list alone (20:06). With `onError` the screen shows what went
 * wrong in its status bar ("" when it's over). Where something waits for them, `ModelsDownload` covers it.
 */
export function SpeechModel({ speech, explain, onError }: { speech: SpeechPort; explain?: boolean; onError?: (text: string) => void }) {
  const { state, run, failed, error: other, download, remove } = useModels(speech);
  const error = failed ? `The download stopped: ${failed}. Press Download to try again.` : other;
  useEffect(() => { onError?.(error); return () => onError?.(""); }, [error, onError]);
  const [removing, setRemoving] = useState(false);
  return (
    <div data-speech-model className="col speech">
      {!state ? <span className="lbl">{error ? "" : "Checking…"}</span> : (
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
              {run && <><span className="mono lbl" data-percent>{run.percent}%</span><progress max={100} value={run.percent} aria-label="Downloading the models" /></>}
              <span className="count">{mb(state.ready || run ? state.bytes : state.left)}</span>
              {run ? <button type="button" className="tp danger" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="stop" /></button>
                : state.ready
                  ? <button type="button" className="btn" aria-label="Remove models" onClick={() => setRemoving(true)}><Icon name="trash" />Remove</button>
                  : <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}><Icon name="download" />Download</button>}
            </div>
          </div>
          {explain && <p className="lbl" data-explain>Required to create your own projects. You don't need them to join a game.</p>}
        </>
      )}
      {error && !onError && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
      {removing && state && (
        <ConfirmDialog kind="delete" title="Remove the models?" yes="Remove models" no="Cancel"
          onYes={() => { setRemoving(false); void remove(); }} onNo={() => setRemoving(false)}>
          {`It frees ${mb(state.bytes)}. New projects can't be made until you download them again.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
