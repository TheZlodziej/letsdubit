import type { Ref } from "react";
import { DialogProgress } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { useEscape } from "../../components/useEscape";
import type { SpeechPort } from "../../ports";
import { mb } from "./mb";
import { useModels } from "./useModels";

/**
 * The models' download, over whatever needs them (DUB-177). It covers its parent, which turns grey, and has no box of
 * its own (Jakub, 26 Dec: "this should be integrated into the new project dialog and should cover it fully"). The same
 * everywhere ("That overlay should be reused across every component that needs the model"). Its parts keep their place
 * before, during and after a failed download.
 */
export function ModelsDownload({ speech, what, onReady, onCancel, ref }: {
  speech: SpeechPort;
  /** What can't be done without them. */
  what: string;
  /** Every model is here. Not called once this is closed. */
  onReady: () => void;
  /** Cancel and Escape, where what's under it has no Close. A download that runs goes on. */
  onCancel?: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const { state, run, failed, error, download } = useModels(speech, onReady);
  useEscape(onCancel ?? null);
  const said = run ? "" : failed || error;
  // It stands alone here, not after "The download stopped:".
  const wrong = said.charAt(0).toUpperCase() + said.slice(1);
  return (
    <div ref={ref} className="models-over" role="alertdialog" aria-label="Download the models" aria-describedby="models-why">
      <div className="models-get">
        <span className={wrong ? "models-icon err" : "models-icon"}><Icon name={wrong ? "error" : "download"} size={40} /></span>
        <h2>{run ? "Downloading the models" : failed ? "The download stopped" : "Download the models"}</h2>
        <div id="models-why" className="models-why">
          {run ? <DialogProgress percent={run.percent} label="Downloading the models" />
            : wrong ? <span role="alert" className="err cut" title={wrong}>{wrong}</span>
              : <span>{what} needs them.{state && ` ${mb(state.left)}`}</span>}
        </div>
        {run ? <button type="button" className="btn danger" aria-label="Stop the download" onClick={() => speech.stop()}><Icon name="stop" />Stop</button>
          : failed ? <button type="button" className="btn pri" onClick={() => void download()}><Icon name="retry" />Try again</button>
            : <button type="button" className="btn pri" aria-label="Download models" onClick={() => void download()}><Icon name="download" />Download</button>}
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}
