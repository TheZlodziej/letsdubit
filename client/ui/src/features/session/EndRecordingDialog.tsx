import { ConfirmDialog } from "../../components/ConfirmDialog";
import { t } from "../../language";

interface Props {
  /** Lines without a take. */
  left: number;
  /** Finish early was pressed, which ends it too (DUB-134). */
  early?: boolean;
  onYes: () => void;
  onNo: () => void;
}

/** Asked before recording ends for everyone on Progress and by what else ends it. Red while lines are missing (DUB-195). */
export function EndRecordingDialog({ left, early, onYes, onNo }: Props) {
  return (
    <ConfirmDialog kind={left > 0 ? "warn" : "ask"} title={t("record.end_ask")} yes={t("common.end_recording")} no={t("common.keep_recording")} onYes={onYes} onNo={onNo}>
      {[early && t("record.finishing_early_ends"), left > 0 && t("record.no_take_yet", { n: left })].filter(Boolean).join(" ")}
    </ConfirmDialog>
  );
}
