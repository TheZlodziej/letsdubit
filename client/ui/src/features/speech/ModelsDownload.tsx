import type { Ref } from "react";
import { DialogProgress } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { useEscape } from "../../components/useEscape";
import type { SpeechPort } from "../../ports";
import { mb } from "./mb";
import { useModels } from "./useModels";
import { t } from "../../language";

/**
 * The models' download, over whatever needs them (DUB-177). It covers its parent, which turns grey, and has no box of
 * its own (Jakub, 26 Dec: "this should be integrated into the new project dialog and should cover it fully"). The same
 * everywhere ("That overlay should be reused across every component that needs the model"). Its parts keep their place
 * before, during and after a failed download.
 */
export function ModelsDownload({ speech, what, onReady, onCancel, ref }: {
  speech: SpeechPort;
  /** What can't be done without them: "A new project needs the models". */
  what: string;
  /** Every model is here. Not called once this is closed. */
  onReady: () => void;
  /** Cancel and Escape, where what's under it has no Close. A download that runs goes on. */
  onCancel?: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const { state, run, failed, error, download } = useModels(speech, onReady);
  useEscape(onCancel ?? null);
  const wrong = run ? "" : failed || error;
  return (
    <div ref={ref} className="models-over" role="alertdialog" aria-label={t("models.title")} aria-describedby="models-why">
      <div className="models-get">
        <span className={wrong ? "models-icon err" : "models-icon"}><Icon name={wrong ? "error" : "download"} size={40} /></span>
        <h2>{run ? t("models.downloading_the") : failed ? t("models.stopped") : t("models.title")}</h2>
        <div id="models-why" className="models-why">
          {run ? <DialogProgress percent={run.percent} label={t("models.downloading_the")} />
            : wrong ? <span role="alert" className="err cut" title={wrong}>{wrong}</span>
              : <span>{state ? t("models.needs", { what, size: mb(state.left) }) : `${what}.`}</span>}
        </div>
        {run ? <button type="button" className="btn danger" aria-label={t("models.stop")} onClick={() => speech.stop()}><Icon name="stop" />{t("common.stop")}</button>
          : failed ? <button type="button" className="btn pri" onClick={() => void download()}><Icon name="retry" />{t("common.try_again")}</button>
            : <button type="button" className="btn pri" aria-label={t("models.get")} onClick={() => void download()}><Icon name="download" />{t("common.download")}</button>}
        {onCancel && <button type="button" className="btn" onClick={onCancel}>{t("common.cancel")}</button>}
      </div>
    </div>
  );
}
